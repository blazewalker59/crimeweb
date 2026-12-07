import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { discover } from "./server/ingest/discover";
import { recordUsage, remainingNeurons } from "./server/ingest/ai-budget";
import {
  DEFAULT_LLM_BUDGET,
  MAX_EXTRACT_CALL_NEURONS,
  extractPending,
} from "./server/ingest/extract";
import { narrateStories } from "./server/ingest/narrate";
import { alertConfig, deliverAlerts, detectStoryEvents } from "./server/ingest/alerts";
import { db } from "./db";
import { privateNoStore } from "./lib/headers";
import { recomputeHeatInputs } from "./server/ingest/heat";
import { pendingCount, refreshEpisodes } from "./server/ingest/refresh";

/**
 * Worker entry.
 *
 * Replaces `@tanstack/react-start/server-entry` as `main` in wrangler.toml.
 * That default entry is only `{ fetch: createStartHandler(defaultStreamHandler) }`
 * — the same handler is kept here verbatim, with a `scheduled` handler added
 * alongside it, because ingest runs on cron.
 */

const startFetch = createStartHandler(defaultStreamHandler) as (
  request: Request,
  ...rest: Array<unknown>
) => Promise<Response> | Response;

async function fetch(request: Request, ...rest: Array<unknown>): Promise<Response> {
  return privateNoStore(request, await startFetch(request, ...rest));
}

/** Must match the weekly entry in wrangler.toml [triggers]. */
const WEEKLY_CRON = "0 7 * * 1";

/** Must match the drain entry in wrangler.toml [triggers]: extraction only,
 *  no TMDb. Each cron invocation gets its own D1-query and subrequest limits,
 *  so a backlog (a new catalogue's back catalogue) drains in days, not weeks. */
const DRAIN_CRON = "30 */4 * * *";

export default {
  fetch,

  // Not async: all the work is handed to waitUntil, so there is nothing to
  // await here and the cron invocation returns immediately.
  scheduled(controller: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        if (controller.cron !== DRAIN_CRON) {
          if (!env.TMDB_API_KEY) {
            console.error("[ingest] TMDB_API_KEY missing; skipping refresh");
            return;
          }
          // Discovery is weekly and much broader than refresh, so it runs on
          // its own cron rather than every day.
          if (controller.cron === WEEKLY_CRON) {
            const disc = await discover(env.TMDB_API_KEY);
            console.log(
              `[discover] queries=${disc.queriesRun} seen=${disc.resultsSeen} ` +
                `sources+=${disc.sourcesAdded} films+=${disc.filmsAdded} ` +
                `deferred=${disc.deferred} tmdb=${disc.tmdbCalls}` +
                (disc.budgetExhausted ? " (budget spent)" : ""),
            );
            // What the guardrails kept out, by reason — the place to look if a
            // real true crime title never shows up.
            console.log(`[discover] rejected ${JSON.stringify(disc.rejected)}`);
            // A discover query returning nothing is a signal: TMDb fails open,
            // so a 200 with no results usually means the filter stopped matching.
            if (disc.emptyQueries.length > 0) {
              console.warn(`[discover] queries returned nothing: ${disc.emptyQueries.join("; ")}`);
            }
          }

          const report = await refreshEpisodes(env.TMDB_API_KEY);
          console.log(
            `[ingest] catalogue=v${report.catalogueVersion} seeded=${report.sourcesSeeded} ` +
              `updated=${report.sourcesUpdated} walked=${report.sourcesWalked} ` +
              `skipped=${report.sourcesSkipped} seen=${report.episodesSeen} ` +
              `inserted=${report.episodesInserted} films=${report.filmsInserted} ` +
              `tmdb=${report.tmdbCalls}` +
              (report.budgetExhausted ? " (budget spent; resumes next run)" : "") +
              ` pending=${await pendingCount()}`,
          );
          // Surfaced rather than swallowed: a Source returning nothing on its
          // first walk usually means its TMDb id went stale.
          if (report.emptySources.length > 0) {
            console.warn(
              `[ingest] sources returned no episodes: ${report.emptySources.join(", ")}`,
            );
          }
          if (report.rejectedSources.length > 0) {
            console.warn(
              `[ingest] discovered sources failing guardrails (not ingested): ` +
                report.rejectedSources.join("; "),
            );
          }
          for (const e of report.errors) console.error(`[ingest] ${e}`);
        }

        // Phase 3: drain a bounded batch of pending items through the LLM.
        // Whatever is left stays pending for the next run. The run's call
        // budget is sized against the day's shared neuron budget (ADR-0007).
        const now = new Date();
        const extractLeft = await remainingNeurons(db(), now, "extract");
        const ex = await extractPending({
          now,
          llmBudget: Math.min(
            DEFAULT_LLM_BUDGET,
            Math.floor(extractLeft / MAX_EXTRACT_CALL_NEURONS),
          ),
        });
        await recordUsage(db(), now, "extract", ex.llmCalls, ex.neurons);
        console.log(
          `[extract] processed=${ex.processed} llm=${ex.llmCalls} neurons~${ex.neurons} failed=${ex.failed} ` +
            `cases=${ex.casesCreated} provisional=${ex.provisional} ` +
            `confirmed=${ex.coverageConfirmed} proposed=${ex.coverageProposed} ` +
            `inherited=${ex.inherited} dupes=${ex.duplicatesFlagged} ` +
            `remaining=${await pendingCount()}`,
        );

        // Phase 3b: Heat inputs. source_count_90d is a sliding window, so it
        // goes stale with no new coverage at all — this must run every cron,
        // not only when ingest inserted something.
        console.log(`[heat] recomputed inputs for ${await recomputeHeatInputs()} cases`);

        // Phase 4: narration — one cached AI draft per changed Story, inside
        // what is left of the day's neurons. Readers never trigger this.
        try {
          const nr = await narrateStories({ now });
          console.log(
            `[narrate] stale=${nr.stale} generated=${nr.generated} failed=${nr.failed} ` +
              `rejected-fields=${nr.rejectedFields} neurons=${nr.neurons}` +
              (nr.budgetExhausted ? " (daily budget spent)" : ""),
          );
        } catch (err) {
          console.error(`[narrate] ${err instanceof Error ? err.message : String(err)}`);
        }

        // Phase 5: "tell me when" — diff every Story against the last run,
        // fan out to the readers who asked, deliver (ADR-0008). Last, so a
        // new telling's narration spans already decide whether it ended.
        try {
          const config = alertConfig(env);
          const det = await detectStoryEvents(db(), now, config);
          const ev = det.events;
          console.log(
            `[alerts] ${det.initialised ? "snapshot taken (first run, nothing sent) " : ""}` +
              `stories+=${ev.new_story} chapters+=${ev.new_chapter} wide+=${ev.broke_wide} ` +
              `endings+=${ev.ending} likely-dupes=${det.likelyDuplicates} deliveries=${det.deliveries}`,
          );
          const del = await deliverAlerts(db(), now, config);
          console.log(
            `[alerts] pushes=${del.pushes} hark=${del.harkIndividual} digests=${del.harkDigests} ` +
              `deferred=${del.deferred} suppressed=${del.suppressed} failed=${del.failed}`,
          );
        } catch (err) {
          console.error(`[alerts] ${err instanceof Error ? err.message : String(err)}`);
        }
      })(),
    );
  },
};
