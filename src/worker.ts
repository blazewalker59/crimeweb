import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { sql } from "drizzle-orm";
import { discover } from "./server/ingest/discover";
import { recordUsage, remainingNeurons } from "./server/ingest/ai-budget";
import {
  DEFAULT_LLM_BUDGET,
  MAX_EXTRACT_CALL_NEURONS,
  extractPending,
} from "./server/ingest/extract";
import { db } from "./db";
import { privateNoStore } from "./lib/headers";
import { legacyRedirect } from "./lib/legacy-redirects";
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

/**
 * Liveness for the post-deploy smoke check: the Worker answers and D1 is
 * reachable. Public and cheap; reveals nothing about the graph.
 */
async function health(): Promise<Response> {
  const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
  try {
    await db().run(sql`SELECT 1`);
    return new Response(JSON.stringify({ ok: true, db: "ok" }), { headers });
  } catch {
    return new Response(JSON.stringify({ ok: false, db: "error" }), { status: 503, headers });
  }
}

async function fetch(request: Request, ...rest: Array<unknown>): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/health") return health();
  const moved = request.method === "GET" ? legacyRedirect(url.pathname) : null;
  if (moved) return Response.redirect(new URL(moved + url.search, url).toString(), 301);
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

        // Drain a bounded batch of pending items through the LLM. Whatever is
        // left stays pending for the next run. The run's call budget is sized
        // against the day's neuron budget (ai-budget.ts). Extraction is the
        // only thing that calls Workers AI.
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
      })(),
    );
  },
};
