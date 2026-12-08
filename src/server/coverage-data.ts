import { eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "@/db/schema";
import type { CaseOverview, CaseScope, CoverageSummary, Telling } from "@/lib/coverage";
import { cases } from "@/db/schema";
import { FILMS_SOURCE_ID, caseOverview, coverageOf } from "@/lib/coverage";
import { followMergeChain } from "@/lib/merge-chain";

/**
 * The reads behind Latest, the case page and search, as plain functions over
 * Drizzle so the integration suite runs them on real D1 (coverage.ts wraps
 * them as server functions). Which rows count is decided in SQL here; how
 * they relate is decided in src/lib/coverage.ts.
 *
 * Lists of ids are passed as one JSON parameter and expanded with
 * `json_each`, because D1 caps a statement at 100 bound parameters.
 */

export type Db = DrizzleD1Database<typeof schema>;

/**
 * The Latest feed lists the curated episodic programs: one case per episode,
 * on a schedule (Dateline, 20/20, 48 Hours, Snapped, Forensic Files…).
 * Docuseries, films and discovered shows still count as prior coverage, but
 * a docuseries drops a dozen episodes about one case at once and discovery
 * finds long-tail shows, so neither belongs in "what just aired" (ADR-0009).
 */
const FEED_SOURCE = sql`s.is_curated = 1 AND s.case_scope = 'episode' AND s.id <> ${FILMS_SOURCE_ID}`;

export function isFeedSource(s: { id: string; isCurated: boolean; caseScope: CaseScope }): boolean {
  return s.isCurated && s.caseScope === "episode" && s.id !== FILMS_SOURCE_ID;
}

const ids = (list: Iterable<string>) => JSON.stringify([...new Set(list)]);

interface TellingRow {
  caseId: string;
  mediaId: string;
  sourceId: string;
  sourceName: string;
  caseScope: CaseScope;
  title: string;
  overview: string | null;
  releasedAt: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  status: "confirmed" | "proposed";
}

export type CaseTelling = Telling & { overview: string | null };

/** Every non-rejected telling of each case, by case id. */
export async function loadTellings(
  d: Db,
  caseIds: Iterable<string>,
): Promise<Map<string, Array<CaseTelling>>> {
  const list = ids(caseIds);
  const out = new Map<string, Array<CaseTelling>>();
  if (list === "[]") return out;
  const rows = await d.all<TellingRow>(sql`
    SELECT cv.case_id AS caseId, m.id AS mediaId, m.source_id AS sourceId,
           s.name AS sourceName, s.case_scope AS caseScope, m.title, m.overview,
           CASE WHEN m.released_at IS NULL THEN NULL
                ELSE date(m.released_at, 'unixepoch') END AS releasedAt,
           m.season_number AS seasonNumber, m.episode_number AS episodeNumber,
           cv.status
    FROM coverage cv
    JOIN media_items m ON m.id = cv.media_item_id
    JOIN sources s ON s.id = m.source_id
    WHERE cv.status <> 'rejected'
      AND cv.case_id IN (SELECT value FROM json_each(${list}))
  `);
  for (const { caseId, ...t } of rows) {
    out.set(caseId, [...(out.get(caseId) ?? []), t]);
  }
  return out;
}

// ── Latest ───────────────────────────────────────────────────────────────────

export interface FeedCase {
  caseId: string;
  title: string;
  location: string | null;
  occurredYear: number | null;
  /** The link to this case is a machine guess awaiting review. */
  proposed: boolean;
  coverage: CoverageSummary;
}

export interface FeedRow {
  mediaId: string;
  sourceId: string;
  sourceName: string;
  title: string;
  overview: string | null;
  releasedAt: string;
  /** Air date of the episode this one repeats (a re-listed rerun), if any. */
  repeatOf: string | null;
  /** `pending`: not matched to a case yet; `failed`: extraction gave up;
   *  `unlinked`: extracted, but no live case link (rejected by a human). */
  state: "linked" | "pending" | "failed" | "unlinked";
  cases: Array<FeedCase>;
}

export interface LatestPage {
  rows: Array<FeedRow>;
  /** Pass as `until` for the next (older) page; null at the end. */
  nextUntil: string | null;
}

interface ItemRow {
  mediaId: string;
  sourceId: string;
  sourceName: string;
  caseScope: CaseScope;
  title: string;
  overview: string | null;
  releasedAt: string;
  seasonNumber: number | null;
  duplicateOf: string | null;
  extractionStatus: string;
}

interface LinkRow {
  mediaId: string;
  caseId: string;
  status: "confirmed" | "proposed";
  title: string;
  location: string | null;
  occurredYear: number | null;
}

export const FEED_PAGE = 60;

/**
 * What aired, newest first: every episode of a feed program up to `now`, on
 * or before `until` (a YYYY-MM-DD cursor), never splitting a day across pages.
 */
export async function loadLatest(
  d: Db,
  opts: { now: Date; sourceId?: string; until?: string; limit?: number },
): Promise<LatestPage> {
  const limit = opts.limit ?? FEED_PAGE;
  const nowSec = Math.floor(opts.now.getTime() / 1000);
  const items = await d.all<ItemRow>(sql`
    SELECT m.id AS mediaId, m.source_id AS sourceId, s.name AS sourceName,
           s.case_scope AS caseScope, m.title, m.overview,
           date(m.released_at, 'unixepoch') AS releasedAt,
           m.season_number AS seasonNumber, m.duplicate_of AS duplicateOf,
           m.extraction_status AS extractionStatus
    FROM media_items m
    JOIN sources s ON s.id = m.source_id
    WHERE ${FEED_SOURCE}
      AND m.released_at IS NOT NULL
      AND m.released_at <= ${nowSec}
      AND (${opts.until ?? null} IS NULL OR m.released_at < unixepoch(${opts.until ?? null}, '+1 day'))
      AND (${opts.sourceId ?? null} IS NULL OR m.source_id = ${opts.sourceId ?? null})
    ORDER BY m.released_at DESC, s.name, m.season_number DESC, m.episode_number DESC, m.id
    LIMIT ${limit + 1}
  `);

  // Never split a day: drop a trailing day the limit cut into, unless it is
  // the only day on the page (then take the whole of it).
  let page = items.slice(0, limit);
  let nextUntil: string | null = null;
  if (items.length > limit) {
    const cutDay = items[limit].releasedAt;
    const whole = page.filter((r) => r.releasedAt !== cutDay);
    if (whole.length > 0) {
      page = whole;
      nextUntil = cutDay;
    } else {
      page = await d.all<ItemRow>(sql`
        SELECT m.id AS mediaId, m.source_id AS sourceId, s.name AS sourceName,
               s.case_scope AS caseScope, m.title, m.overview,
               date(m.released_at, 'unixepoch') AS releasedAt,
               m.season_number AS seasonNumber, m.duplicate_of AS duplicateOf,
               m.extraction_status AS extractionStatus
        FROM media_items m
        JOIN sources s ON s.id = m.source_id
        WHERE ${FEED_SOURCE}
          AND date(m.released_at, 'unixepoch') = ${cutDay}
          AND (${opts.sourceId ?? null} IS NULL OR m.source_id = ${opts.sourceId ?? null})
        ORDER BY s.name, m.season_number DESC, m.episode_number DESC, m.id
      `);
      const prev = new Date(Date.parse(`${cutDay}T00:00:00Z`) - 86_400_000);
      nextUntil = prev.toISOString().slice(0, 10);
    }
  }

  return { rows: await feedRows(d, page), nextUntil };
}

async function feedRows(d: Db, page: Array<ItemRow>): Promise<Array<FeedRow>> {
  if (page.length === 0) return [];
  // A re-listed rerun has no links of its own; it shares its original's.
  const linkedId = (r: ItemRow) => r.duplicateOf ?? r.mediaId;
  const links = await d.all<LinkRow>(sql`
    SELECT cv.media_item_id AS mediaId, cv.case_id AS caseId, cv.status,
           c.display_title AS title, c.location, c.occurred_year AS occurredYear
    FROM coverage cv
    JOIN cases c ON c.id = cv.case_id AND c.merged_into IS NULL
    WHERE cv.status <> 'rejected'
      AND cv.media_item_id IN (SELECT value FROM json_each(${ids(page.map(linkedId))}))
  `);
  const tellings = await loadTellings(
    d,
    links.map((l) => l.caseId),
  );

  return page.map((r) => {
    const mine = links.filter((l) => l.mediaId === linkedId(r));
    const original = r.duplicateOf
      ? [...tellings.values()].flat().find((t) => t.mediaId === r.duplicateOf)
      : undefined;
    const state: FeedRow["state"] =
      mine.length > 0
        ? "linked"
        : r.extractionStatus === "pending" || r.extractionStatus === "stale"
          ? "pending"
          : r.extractionStatus === "failed"
            ? "failed"
            : "unlinked";
    return {
      mediaId: r.mediaId,
      sourceId: r.sourceId,
      sourceName: r.sourceName,
      title: r.title,
      overview: r.overview,
      releasedAt: r.releasedAt,
      repeatOf: original?.releasedAt ?? null,
      state,
      cases: mine.map((l) => ({
        caseId: l.caseId,
        title: l.title,
        location: l.location,
        occurredYear: l.occurredYear,
        proposed: l.status === "proposed",
        coverage: coverageOf(
          {
            mediaId: r.mediaId,
            sourceId: r.sourceId,
            caseScope: r.caseScope,
            seasonNumber: r.seasonNumber,
            releasedAt: r.releasedAt,
            title: r.title,
          },
          tellings.get(l.caseId) ?? [],
        ),
      })),
    };
  });
}

export interface FeedSource {
  id: string;
  name: string;
  episodes: number;
  lastAired: string | null;
}

/** The programs Latest can be filtered to, most episodes first. */
export async function loadFeedSources(d: Db): Promise<Array<FeedSource>> {
  return await d.all<FeedSource>(sql`
    SELECT s.id, s.name, count(m.id) AS episodes,
           date(max(m.released_at), 'unixepoch') AS lastAired
    FROM sources s
    JOIN media_items m ON m.source_id = s.id
    WHERE ${FEED_SOURCE}
    GROUP BY s.id
    ORDER BY episodes DESC, s.name
  `);
}

// ── The case page ────────────────────────────────────────────────────────────

/** Where a case id actually lives now: itself, its merge survivor, or nowhere. */
export async function resolveCaseId(d: Db, caseId: string): Promise<string | null> {
  return await followMergeChain(caseId, async (id) => {
    const [row] = await d
      .select({ mergedInto: cases.mergedInto })
      .from(cases)
      .where(eq(cases.id, id));
    return row ? row.mergedInto : undefined;
  });
}

export interface CasePage {
  id: string;
  title: string;
  location: string | null;
  occurredYear: number | null;
  summary: string | null;
  isProvisional: boolean;
  overview: CaseOverview;
  /** Synopses by media id; the overview carries tellings without them. */
  synopses: Record<string, string | null>;
}

/** A live case and every telling of it. Resolve merges first. */
export async function loadCasePage(d: Db, caseId: string): Promise<CasePage | null> {
  const [c] = await d
    .select({
      id: cases.id,
      displayTitle: cases.displayTitle,
      location: cases.location,
      occurredYear: cases.occurredYear,
      summary: cases.summary,
      isProvisional: cases.isProvisional,
      mergedInto: cases.mergedInto,
    })
    .from(cases)
    .where(eq(cases.id, caseId));
  if (!c || c.mergedInto) return null;
  const tellings = (await loadTellings(d, [caseId])).get(caseId) ?? [];
  return {
    id: c.id,
    title: c.displayTitle,
    location: c.location,
    occurredYear: c.occurredYear,
    summary: c.summary,
    isProvisional: c.isProvisional,
    overview: caseOverview(tellings),
    synopses: Object.fromEntries(tellings.map((t) => [t.mediaId, t.overview])),
  };
}

// ── Search ───────────────────────────────────────────────────────────────────

/** FTS5 treats punctuation as syntax, so a raw query can be a syntax error. */
export function toMatchQuery(raw: string): string | null {
  const terms = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
  if (terms.length === 0) return null;
  // Prefix-match the last term so search feels responsive as you type.
  return terms.map((t, i) => (i === terms.length - 1 ? `${t}*` : t)).join(" AND ");
}

export interface CaseHit {
  id: string;
  title: string;
  location: string | null;
  occurredYear: number | null;
  tellings: number;
  programs: Array<string>;
  firstDate: string | null;
  lastDate: string | null;
}

export interface EpisodeHit {
  mediaId: string;
  title: string;
  sourceName: string;
  releasedAt: string | null;
  caseId: string | null;
  caseTitle: string | null;
  coverage: CoverageSummary | null;
}

export async function searchCoverage(
  d: Db,
  raw: string,
): Promise<{ cases: Array<CaseHit>; episodes: Array<EpisodeHit> }> {
  const match = toMatchQuery(raw);
  if (!match) return { cases: [], episodes: [] };

  const caseRows = await d.all<{
    id: string;
    title: string;
    location: string | null;
    occurredYear: number | null;
  }>(sql`
    SELECT c.id, c.display_title AS title, c.location, c.occurred_year AS occurredYear
    FROM cases_fts f
    JOIN cases c ON c.rowid = f.rowid
    WHERE cases_fts MATCH ${match} AND c.merged_into IS NULL
    ORDER BY rank
    LIMIT 25
  `);

  const media = await d.all<{
    mediaId: string;
    title: string;
    sourceId: string;
    sourceName: string;
    caseScope: CaseScope;
    seasonNumber: number | null;
    releasedAt: string | null;
    caseId: string | null;
    caseTitle: string | null;
  }>(sql`
    SELECT m.id AS mediaId, m.title, s.id AS sourceId, s.name AS sourceName,
           s.case_scope AS caseScope, m.season_number AS seasonNumber,
           CASE WHEN m.released_at IS NULL THEN NULL
                ELSE date(m.released_at, 'unixepoch') END AS releasedAt,
           c.id AS caseId, c.display_title AS caseTitle
    FROM media_fts f
    JOIN media_items m ON m.rowid = f.rowid
    JOIN sources s ON s.id = m.source_id
    -- A rejected link is a human saying "not this case". Merged-away cases
    -- never surface; a rerun takes its original's case.
    LEFT JOIN coverage cv ON cv.media_item_id = coalesce(m.duplicate_of, m.id)
      AND cv.status <> 'rejected'
    LEFT JOIN cases c ON c.id = cv.case_id AND c.merged_into IS NULL
    WHERE media_fts MATCH ${match}
    ORDER BY rank, m.released_at DESC
    LIMIT 25
  `);

  const tellings = await loadTellings(d, [
    ...caseRows.map((c) => c.id),
    ...media.flatMap((m) => (m.caseId ? [m.caseId] : [])),
  ]);

  return {
    cases: caseRows.map((c) => {
      const o = caseOverview(tellings.get(c.id) ?? []);
      return {
        ...c,
        tellings: o.entries.filter((e) => !e.proposed).length,
        programs: o.programs.map((p) => p.name),
        firstDate: o.firstDate,
        lastDate: o.lastDate,
      };
    }),
    episodes: media.map((m) => ({
      mediaId: m.mediaId,
      title: m.title,
      sourceName: m.sourceName,
      releasedAt: m.releasedAt,
      caseId: m.caseId,
      caseTitle: m.caseTitle,
      coverage: m.caseId ? coverageOf(m, tellings.get(m.caseId) ?? []) : null,
    })),
  };
}
