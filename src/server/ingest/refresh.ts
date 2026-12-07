import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  CATALOGUE_VERSION,
  CURATED_FILMS,
  CURATED_SHOWS,
  FILMS_SOURCE,
  sourceIdFor,
} from "./catalogue";
import {
  defaultBackfill,
  inferCaseScope,
  inferKind,
  isDue,
  screenShowDetails,
  seasonsToWalk,
  windowCutoff,
} from "./classify";
import { BudgetExhausted, TmdbBudget, TmdbClient } from "./tmdb";
import type { CuratedFilm, CuratedShow } from "./catalogue";
import { db } from "@/db";
import { mediaItems, sources } from "@/db/schema";

/**
 * The REFRESH phase of ingest: pull episodes for known Sources (and curated
 * films) into `media_items` as `extraction_status = 'pending'`.
 *
 * `media_items.extraction_status` IS the work queue — no Cloudflare Queue and
 * no second Worker. Inserts are idempotent on unique(tmdb_id, kind), so a
 * crashed or timed-out run is simply repeated.
 *
 * Sources are visited least-recently-refreshed first, under a per-run TMDb
 * request budget. A run that spends its budget stops; `sources.refreshed_at`
 * is only stamped after a COMPLETE walk, so the next run resumes with the
 * Sources this one never reached. Ended shows are re-walked monthly, not daily.
 *
 * Discovery (finding Sources nobody told us about) is a separate, weekly phase.
 */

/** TMDb requests one refresh run may spend. The first walk of the v2
 *  catalogue needs ~450 (one details call plus one per season), so it spreads
 *  over about three daily runs; steady state is ~1 + 2 per active Source. */
export const REFRESH_BUDGET = 150;

export interface RefreshReport {
  catalogueVersion: number;
  sourcesSeeded: number;
  sourcesUpdated: number;
  sourcesWalked: number;
  sourcesSkipped: number;
  episodesSeen: number;
  episodesInserted: number;
  filmsInserted: number;
  tmdbCalls: number;
  budgetExhausted: boolean;
  emptySources: Array<string>;
  rejectedSources: Array<string>;
  errors: Array<string>;
}

/**
 * Upsert the curated catalogue into `sources`. New entries are inserted;
 * existing rows get the catalogue's scope and curated flag, so a catalogue
 * change (or a discovered show later curated) takes effect on deploy. Names
 * are left alone once set: a human may have tidied one.
 */
export interface Catalogue {
  shows: ReadonlyArray<CuratedShow>;
  films: ReadonlyArray<CuratedFilm>;
}

export const CATALOGUE: Catalogue = { shows: CURATED_SHOWS, films: CURATED_FILMS };

export async function seedCuratedSources(
  now = new Date(),
  catalogue: Catalogue = CATALOGUE,
): Promise<{ seeded: number; updated: number }> {
  const d = db();
  const existing = await d
    .select({
      tmdbId: sources.tmdbId,
      caseScope: sources.caseScope,
      kind: sources.kind,
      isCurated: sources.isCurated,
    })
    .from(sources);
  const byTmdb = new Map(existing.map((s) => [s.tmdbId, s]));

  const writes = [];
  let seeded = 0;
  let updated = 0;
  for (const s of catalogue.shows) {
    const row = byTmdb.get(s.tmdbId);
    if (!row) {
      writes.push(
        d
          .insert(sources)
          .values({
            id: sourceIdFor(s.tmdbId),
            tmdbId: s.tmdbId,
            name: s.name,
            kind: s.kind,
            isCurated: true,
            caseScope: s.caseScope,
            createdAt: now,
          })
          .onConflictDoNothing(),
      );
      seeded++;
    } else if (row.caseScope !== s.caseScope || row.kind !== s.kind || !row.isCurated) {
      writes.push(
        d
          .update(sources)
          .set({ caseScope: s.caseScope, kind: s.kind, isCurated: true })
          .where(eq(sources.tmdbId, s.tmdbId)),
      );
      updated++;
    }
  }
  if (!byTmdb.has(FILMS_SOURCE.tmdbId)) {
    writes.push(
      d
        .insert(sources)
        .values({
          id: FILMS_SOURCE.id,
          tmdbId: FILMS_SOURCE.tmdbId,
          name: FILMS_SOURCE.name,
          kind: FILMS_SOURCE.kind,
          isCurated: true,
          caseScope: "episode",
          createdAt: now,
        })
        .onConflictDoNothing(),
    );
  }
  // One D1 round trip, not one per Source: a Worker invocation may make
  // 1,000 D1 queries, and a batch counts as one.
  const [first, ...rest] = writes;
  if (first) await d.batch([first, ...rest]);
  return { seeded, updated };
}

export interface RefreshOptions {
  now?: Date;
  budget?: number;
  /** Injected in tests so retries do not actually wait. */
  sleep?: (ms: number) => Promise<void>;
  /** Injected in tests; production always uses the real catalogue. */
  catalogue?: Catalogue;
}

export async function refreshEpisodes(
  apiKey: string,
  opts: RefreshOptions = {},
): Promise<RefreshReport> {
  const now = opts.now ?? new Date();
  const d = db();
  const tmdb = new TmdbClient(apiKey, {
    budget: new TmdbBudget(opts.budget ?? REFRESH_BUDGET),
    sleep: opts.sleep,
  });
  const catalogue = opts.catalogue ?? CATALOGUE;
  const seed = await seedCuratedSources(now, catalogue);
  const report: RefreshReport = {
    catalogueVersion: CATALOGUE_VERSION,
    sourcesSeeded: seed.seeded,
    sourcesUpdated: seed.updated,
    sourcesWalked: 0,
    sourcesSkipped: 0,
    episodesSeen: 0,
    episodesInserted: 0,
    filmsInserted: 0,
    tmdbCalls: 0,
    budgetExhausted: false,
    emptySources: [],
    rejectedSources: [],
    errors: [],
  };

  try {
    // Films first: a handful of one-off calls, never repeated once ingested.
    report.filmsInserted = await ingestCuratedFilms(tmdb, now, catalogue.films, report.errors);

    // Never-walked first, then least recently walked: round-robin under the
    // budget, so a growing Source list degrades to a longer cycle, not to
    // starving whichever Sources sort last.
    const rows = await d
      .select()
      .from(sources)
      .where(sql`${sources.tmdbId} > 0`)
      .orderBy(sql`${sources.refreshedAt} IS NOT NULL`, asc(sources.refreshedAt), asc(sources.id));

    for (const source of rows) {
      if (!isDue(source, now)) {
        report.sourcesSkipped++;
        continue;
      }
      try {
        await walkSource(tmdb, source, now, report, catalogue);
      } catch (err) {
        if (err instanceof BudgetExhausted) throw err;
        report.errors.push(`${source.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    if (!(err instanceof BudgetExhausted)) throw err;
    report.budgetExhausted = true;
  }

  report.tmdbCalls = tmdb.budget.used;
  return report;
}

async function walkSource(
  tmdb: TmdbClient,
  source: typeof sources.$inferSelect,
  now: Date,
  report: RefreshReport,
  catalogue: Catalogue,
): Promise<void> {
  const d = db();
  const details = await tmdb.showDetails(source.tmdbId);

  // Discovery's guardrails, re-applied to Sources nobody curated: older runs
  // added shows with no guardrails at all, and TMDb metadata changes. A
  // failing Source is stamped as walked (so it is not re-checked every day)
  // and reported, but ingests nothing.
  if (!source.isCurated) {
    const verdict = screenShowDetails(details);
    if (!verdict.accept) {
      report.rejectedSources.push(`${source.name}: ${verdict.reason}`);
      await d
        .update(sources)
        .set({ tmdbStatus: details.status ?? null, refreshedAt: now })
        .where(eq(sources.id, source.id));
      return;
    }
  }

  // A discovered Source walked for the first time is classified here: rows
  // added before ADR-0005 carry the column default, not a real judgement.
  // Curated Sources keep the catalogue's scope; later walks keep whatever is
  // stored, so a human correction sticks.
  const classify = !source.isCurated && source.refreshedAt === null;
  const caseScope = classify ? inferCaseScope(details) : source.caseScope;
  const kind = classify ? inferKind(details) : source.kind;

  const curated = catalogue.shows.find((s) => s.tmdbId === source.tmdbId);
  const policy = {
    caseScope,
    backfill: curated?.backfill ?? defaultBackfill(caseScope),
    walkedBefore: source.refreshedAt !== null,
  };
  const cutoff = windowCutoff(policy, now);
  const seasonNumbers = (details.seasons ?? []).map((s) => s.season_number);

  let seen = 0;
  for (const seasonNumber of seasonsToWalk(policy, seasonNumbers)) {
    const episodes = await tmdb.seasonEpisodes(source.tmdbId, seasonNumber);
    const rows = [];
    for (const ep of episodes) {
      if (!ep.air_date) continue;
      const airedAt = new Date(ep.air_date);
      if (Number.isNaN(airedAt.getTime())) continue;
      // Not yet aired: TMDb carries placeholders ("Episode 5") for announced
      // episodes. They would be extracted as junk and never refreshed.
      if (airedAt > now) continue;
      if (cutoff && airedAt < cutoff) continue;
      seen++;
      rows.push({
        id: `mi_${ep.id}`,
        sourceId: source.id,
        tmdbId: ep.id,
        kind: "episode" as const,
        title: ep.name,
        overview: ep.overview && ep.overview.length > 0 ? ep.overview : null,
        stillPath: ep.still_path,
        releasedAt: airedAt,
        seasonNumber: ep.season_number,
        episodeNumber: ep.episode_number,
        extractionStatus: "pending" as const,
        ingestedAt: now,
      });
    }
    report.episodesInserted += await insertMedia(rows);
  }
  report.episodesSeen += seen;
  report.sourcesWalked++;

  // Stamped only after the whole walk: an interrupted walk is redone in full
  // next run, which costs a few idempotent inserts and loses nothing.
  await d
    .update(sources)
    .set({
      caseScope,
      kind,
      overview: details.overview && details.overview.length > 0 ? details.overview : null,
      tmdbStatus: details.status ?? null,
      refreshedAt: now,
    })
    .where(eq(sources.id, source.id));

  // A Source returning nothing on its first walk is a signal, not a success:
  // TMDb metadata is volunteer-edited and a show id can go stale. On later
  // walks, a quiet season is normal.
  if (seen === 0 && !policy.walkedBefore) report.emptySources.push(source.name);
}

/** Insert media rows in one batch (D1 counts a batch as one query). Returns
 *  how many were new — unique(tmdb_id, kind) makes repeats no-ops. */
async function insertMedia(rows: Array<typeof mediaItems.$inferInsert>): Promise<number> {
  if (rows.length === 0) return 0;
  const d = db();
  // D1 caps bound parameters at 100 per statement; one row per statement.
  const statements = rows.map((r) =>
    d.insert(mediaItems).values(r).onConflictDoNothing().returning({ id: mediaItems.id }),
  );
  const [first, ...rest] = statements;
  const results = await d.batch([first!, ...rest]);
  return results.reduce((n, r) => n + r.length, 0);
}

/** Curated films not yet in the catalogue: one details call each, once. */
async function ingestCuratedFilms(
  tmdb: TmdbClient,
  now: Date,
  films: ReadonlyArray<CuratedFilm>,
  errors: Array<string>,
): Promise<number> {
  const d = db();
  if (films.length === 0) return 0;
  const ids = films.map((f) => f.tmdbId);
  // kind matters: TMDb movie and episode ids share one number space.
  const have = await d
    .select({ tmdbId: mediaItems.tmdbId })
    .from(mediaItems)
    .where(and(eq(mediaItems.kind, "film"), inArray(mediaItems.tmdbId, ids)));
  const present = new Set(have.map((h) => h.tmdbId));
  const missing = films.filter((f) => !present.has(f.tmdbId));

  const rows: Array<typeof mediaItems.$inferInsert> = [];
  let inserted = 0;
  try {
    for (const film of missing) {
      try {
        const movie = await tmdb.movieDetails(film.tmdbId);
        const released = movie.release_date ? new Date(movie.release_date) : null;
        rows.push(filmRow(movie, released, now));
      } catch (err) {
        if (err instanceof BudgetExhausted) throw err;
        errors.push(`${film.title}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } finally {
    // Keep what was fetched even if the budget ran out part-way.
    inserted = await insertMedia(rows);
  }
  return inserted;
}

export function filmRow(
  movie: { id: number; title: string; overview: string | null; backdrop_path: string | null },
  released: Date | null,
  now: Date,
): typeof mediaItems.$inferInsert {
  return {
    id: `mi_film_${movie.id}`,
    sourceId: FILMS_SOURCE.id,
    tmdbId: movie.id,
    kind: "film",
    title: movie.title,
    overview: movie.overview && movie.overview.length > 0 ? movie.overview : null,
    stillPath: movie.backdrop_path,
    releasedAt: released && !Number.isNaN(released.getTime()) ? released : null,
    extractionStatus: "pending",
    ingestedAt: now,
  };
}

/** Count of items still awaiting extraction — the queue depth. */
export async function pendingCount(): Promise<number> {
  const [row] = await db()
    .select({ n: sql<number>`count(*)` })
    .from(mediaItems)
    .where(eq(mediaItems.extractionStatus, "pending"));
  return row?.n ?? 0;
}
