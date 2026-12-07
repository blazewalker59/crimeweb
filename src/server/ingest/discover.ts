import { inArray } from "drizzle-orm";
import { FILMS_SOURCE, sourceIdFor } from "./catalogue";
import { inferCaseScope, inferKind, screenDiscoverResult, screenShowDetails } from "./classify";
import { filmRow } from "./refresh";
import { BudgetExhausted, TmdbBudget, TmdbClient } from "./tmdb";
import type { DiscoverResult } from "./classify";
import { db } from "@/db";
import { mediaItems, sources } from "@/db/schema";

/**
 * The DISCOVERY phase of ingest — finding true crime programming nobody told
 * us to look for. Weekly, distinct from the daily refresh.
 *
 * Discovery provides BREADTH; the curated catalogue (catalogue.ts) stays as a
 * permanent FLOOR. A union of queries reaches 25 of 26 known titles, but no
 * single query beats 21/26, and the best one misses 20/20 outright because
 * TMDb has it untagged for Crime. Those are volunteer metadata gaps, so a
 * discovery-only pipeline is one anonymous edit away from dropping a flagship
 * show. See docs/research/tmdb-discovery-surface.md.
 *
 * Every result passes the guardrails in classify.ts before anything is
 * written: keyword and genre tags also match scripted dramatisations, air-
 * crash reconstructions and paranormal series. New TV Sources get one details
 * call (full genres, type, episode count) for a second screen and to infer
 * their case scope (ADR-0005).
 *
 * Idempotent (existing Sources and films are skipped before any request is
 * spent on them) and bounded (a request budget and a cap on new Sources per
 * run, so one week's discoveries cannot balloon the daily refresh).
 */

/** Keyword IDs verified against /search/keyword — see the research doc. */
const KW = {
  trueCrime: 33722,
  crimeDocumentary: 307587,
  coldCase: 210662,
  murderInvestigation: 161982,
} as const;

const GENRE_DOCUMENTARY = 99;
const GENRE_CRIME = 80;

/** TV `with_type`: 2 = Miniseries (staff mapping, see the research doc). */
const TYPE_MINISERIES = 2;

/** Streamer network ids, OR-ed — `,` (AND) on with_networks always returns 0. */
const STREAMER_NETWORKS = "213|49|3186|453|3353|1024|2552|4330";

export interface DiscoverQuery {
  path: "tv" | "movie";
  params: string;
  why: string;
}

/**
 * Deliberately overlapping: each covers a different metadata gap, and no one
 * of them is sufficient.
 */
export const QUERIES: ReadonlyArray<DiscoverQuery> = [
  {
    path: "tv",
    params: `with_genres=${GENRE_DOCUMENTARY},${GENRE_CRIME}`,
    why: "documentary AND crime",
  },
  { path: "tv", params: `with_keywords=${KW.trueCrime}`, why: "true crime keyword" },
  {
    path: "tv",
    params: `with_keywords=${KW.crimeDocumentary}|${KW.coldCase}|${KW.murderInvestigation}`,
    why: "catches 20/20, which lacks the Crime genre",
  },
  {
    path: "tv",
    params: `with_genres=${GENRE_DOCUMENTARY},${GENRE_CRIME}&with_type=${TYPE_MINISERIES}`,
    why: "limited docuseries — TMDb types them Miniseries, which outranks Documentary",
  },
  {
    path: "tv",
    params: `with_networks=${STREAMER_NETWORKS}&with_genres=${GENRE_DOCUMENTARY}`,
    why: "streamer originals, incl. ones missing the Crime genre (LuLaRich)",
  },
  {
    path: "movie",
    params: `with_genres=${GENRE_DOCUMENTARY},${GENRE_CRIME}`,
    why: "documentary films",
  },
  {
    path: "movie",
    params: `with_genres=${GENRE_DOCUMENTARY}&with_keywords=${KW.trueCrime}`,
    why: "documentary films missing the Crime genre (The Menendez Brothers)",
  },
];

/** TMDb requests one discovery run may spend: the queries plus details calls. */
export const DISCOVER_BUDGET = 40;

/** New TV Sources one run may add. Each joins the daily refresh, so this caps
 *  how fast discovery can grow ingest's steady-state cost. */
export const MAX_NEW_SOURCES_PER_RUN = 10;

export interface DiscoverReport {
  queriesRun: number;
  resultsSeen: number;
  sourcesAdded: number;
  filmsAdded: number;
  /** Rejections by guardrail reason, e.g. { "not a documentary": 7 }. */
  rejected: Record<string, number>;
  deferred: number;
  tmdbCalls: number;
  budgetExhausted: boolean;
  emptyQueries: Array<string>;
}

/** The sort each path actually supports. `release_date.desc` is NOT a movie
 *  sort — TMDb silently falls back to popularity — so the movie queries were
 *  never newest-first until this used `primary_release_date`. */
export function queryUrl(q: DiscoverQuery, today: string, page = 1): string {
  const [sort, lte] =
    q.path === "tv"
      ? ["first_air_date.desc", "first_air_date.lte"]
      : ["primary_release_date.desc", "primary_release_date.lte"];
  return `/discover/${q.path}?${q.params}&sort_by=${sort}&${lte}=${today}&include_adult=false&page=${page}`;
}

export interface DiscoverOptions {
  now?: Date;
  budget?: number;
  maxNewSources?: number;
  sleep?: (ms: number) => Promise<void>;
}

export async function discover(
  apiKey: string,
  opts: DiscoverOptions = {},
): Promise<DiscoverReport> {
  const now = opts.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const maxNew = opts.maxNewSources ?? MAX_NEW_SOURCES_PER_RUN;
  const tmdb = new TmdbClient(apiKey, {
    budget: new TmdbBudget(opts.budget ?? DISCOVER_BUDGET),
    sleep: opts.sleep,
  });
  const report: DiscoverReport = {
    queriesRun: 0,
    resultsSeen: 0,
    sourcesAdded: 0,
    filmsAdded: 0,
    rejected: {},
    deferred: 0,
    tmdbCalls: 0,
    budgetExhausted: false,
    emptyQueries: [],
  };
  const rejectFor = (reason: string) => {
    report.rejected[reason] = (report.rejected[reason] ?? 0) + 1;
  };

  // Seen within this run, across overlapping queries: one decision per title.
  const decided = new Set<string>();

  try {
    for (const q of QUERIES) {
      let results: Array<DiscoverResult>;
      try {
        const body = await tmdb.get<{ results?: Array<DiscoverResult> }>(queryUrl(q, today));
        results = body.results ?? [];
      } catch (err) {
        if (err instanceof BudgetExhausted) throw err;
        report.emptyQueries.push(`${q.path}: ${q.why} (error)`);
        continue;
      }
      report.queriesRun++;
      report.resultsSeen += results.length;

      // A query returning nothing is a signal, not a success: TMDb fails
      // open, so it usually means the filter stopped matching.
      if (results.length === 0) {
        report.emptyQueries.push(`${q.path}: ${q.why}`);
        continue;
      }

      const fresh = results.filter((r) => !decided.has(`${q.path}/${r.id}`));
      for (const r of fresh) decided.add(`${q.path}/${r.id}`);

      if (q.path === "tv") {
        await considerShows(fresh, { tmdb, today, now, maxNew, report, rejectFor });
      } else {
        await considerFilms(fresh, { today, now, report, rejectFor });
      }
    }
  } catch (err) {
    if (!(err instanceof BudgetExhausted)) throw err;
    report.budgetExhausted = true;
  }

  report.tmdbCalls = tmdb.budget.used;
  return report;
}

interface Ctx {
  today: string;
  now: Date;
  report: DiscoverReport;
  rejectFor: (reason: string) => void;
}

async function considerShows(
  results: Array<DiscoverResult>,
  ctx: Ctx & { tmdb: TmdbClient; maxNew: number },
): Promise<void> {
  const d = db();
  if (results.length === 0) return;
  // Known Sources are skipped before any request is spent on them, so a
  // repeat run is free and changes nothing.
  const known = await d
    .select({ tmdbId: sources.tmdbId })
    .from(sources)
    .where(
      inArray(
        sources.tmdbId,
        results.map((r) => r.id),
      ),
    );
  const knownIds = new Set(known.map((k) => k.tmdbId));

  for (const r of results) {
    if (knownIds.has(r.id)) continue;
    const screen = screenDiscoverResult(r, "tv", ctx.today);
    if (!screen.accept) {
      ctx.rejectFor(screen.reason);
      continue;
    }
    if (ctx.report.sourcesAdded >= ctx.maxNew) {
      // Not lost: still unknown, so a later run reconsiders it.
      ctx.report.deferred++;
      continue;
    }

    const details = await ctx.tmdb.showDetails(r.id).catch((err: unknown) => {
      if (err instanceof BudgetExhausted) throw err;
      return null;
    });
    if (!details) {
      ctx.rejectFor("details unavailable");
      continue;
    }
    const second = screenShowDetails(details);
    if (!second.accept) {
      ctx.rejectFor(second.reason);
      continue;
    }

    // NOT marked curated: the catalogue is a hand-maintained floor, and
    // discovery must not silently grow it.
    const inserted = await d
      .insert(sources)
      .values({
        id: sourceIdFor(r.id),
        tmdbId: r.id,
        name: details.name || r.name || `Show ${r.id}`,
        kind: inferKind(details),
        isCurated: false,
        caseScope: inferCaseScope(details),
        overview: details.overview && details.overview.length > 0 ? details.overview : null,
        tmdbStatus: details.status ?? null,
        createdAt: ctx.now,
      })
      .onConflictDoNothing()
      .returning({ id: sources.id });
    ctx.report.sourcesAdded += inserted.length;
  }
}

async function considerFilms(results: Array<DiscoverResult>, ctx: Ctx): Promise<void> {
  const d = db();
  const accepted = [];
  for (const r of results) {
    const screen = screenDiscoverResult(r, "movie", ctx.today);
    if (!screen.accept) {
      ctx.rejectFor(screen.reason);
      continue;
    }
    accepted.push(r);
  }
  if (accepted.length === 0) return;

  await d
    .insert(sources)
    .values({
      id: FILMS_SOURCE.id,
      tmdbId: FILMS_SOURCE.tmdbId,
      name: FILMS_SOURCE.name,
      kind: FILMS_SOURCE.kind,
      isCurated: true,
      caseScope: "episode",
      createdAt: ctx.now,
    })
    .onConflictDoNothing();

  const statements = accepted.map((r) => {
    const released = r.release_date ? new Date(r.release_date) : null;
    return d
      .insert(mediaItems)
      .values(
        filmRow(
          {
            id: r.id,
            title: r.title ?? `Film ${r.id}`,
            overview: r.overview,
            backdrop_path: r.backdrop_path,
          },
          released,
          ctx.now,
        ),
      )
      .onConflictDoNothing()
      .returning({ id: mediaItems.id });
  });
  const [first, ...rest] = statements;
  const inserted = await d.batch([first!, ...rest]);
  ctx.report.filmsAdded += inserted.reduce((n, rows) => n + rows.length, 0);
}
