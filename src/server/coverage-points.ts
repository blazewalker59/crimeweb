import { and, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "@/db/schema";
import type { CoveragePoint } from "@/lib/convergence";
import { casePeople, cases, coverage, mediaItems, sources } from "@/db/schema";
import { followMergeChain } from "@/lib/merge-chain";

/**
 * The queries behind the Convergence briefing and the case dossier.
 *
 * Plain functions over a Drizzle instance rather than server functions, so
 * the integration suite can run them against a real D1: which rows count is
 * decided here (confirmed only, live Cases only, dated only), and that is
 * exactly the kind of rule a fake would get wrong.
 */

export type Db = DrizzleD1Database<typeof schema>;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Confirmed, dated Coverage of live Cases — the input to `waves()`.
 *
 * Loads ALL history, not just the briefing period: whether a Wave is a
 * Revival, and when it started, depends on what came before the period. At
 * ~300 rows that is nothing; revisit past ~10k.
 */
export async function loadCoveragePoints(d: Db, caseId?: string): Promise<Array<CoveragePoint>> {
  const rows = await d
    .select({
      mediaId: mediaItems.id,
      caseId: coverage.caseId,
      sourceId: sources.id,
      sourceName: sources.name,
      title: mediaItems.title,
      releasedAt: mediaItems.releasedAt,
    })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
    .innerJoin(cases, eq(cases.id, coverage.caseId))
    .where(
      and(
        eq(coverage.status, "confirmed"),
        isNull(cases.mergedInto),
        isNotNull(mediaItems.releasedAt),
        // A within-source duplicate is the same broadcast listed twice; it
        // would show as a second dot for nothing.
        isNull(mediaItems.duplicateOf),
        caseId ? eq(coverage.caseId, caseId) : undefined,
      ),
    );

  return rows.flatMap((r) =>
    r.caseId && r.releasedAt ? [{ ...r, caseId: r.caseId, releasedAt: iso(r.releasedAt) }] : [],
  );
}

export interface CaseMeta {
  id: string;
  displayTitle: string;
  location: string | null;
  occurredYear: number | null;
  isProvisional: boolean;
}

export async function loadCaseMeta(d: Db, ids: Array<string>): Promise<Map<string, CaseMeta>> {
  if (ids.length === 0) return new Map();
  const rows = await d
    .select({
      id: cases.id,
      displayTitle: cases.displayTitle,
      location: cases.location,
      occurredYear: cases.occurredYear,
      isProvisional: cases.isProvisional,
    })
    .from(cases)
    .where(inArray(cases.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

export interface DossierCoverage {
  coverageId: string;
  mediaId: string;
  sourceId: string;
  sourceName: string;
  title: string;
  overview: string | null;
  stillPath: string | null;
  kind: "episode" | "film";
  releasedAt: string | null;
  status: "proposed" | "confirmed";
  confidence: number | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  caseScope: "episode" | "season" | "series";
}

export interface DossierData {
  case: CaseMeta & { summary: string | null };
  people: Array<{ name: string; role: string }>;
  /** Everything not rejected, newest first — proposed links included and
   *  labelled, because hiding them would hide what the review queue is for. */
  coverage: Array<DossierCoverage>;
}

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

/** A live Case's dossier. Call `resolveCaseId` first; this does not follow merges. */
export async function loadDossier(d: Db, caseId: string): Promise<DossierData | null> {
  const [c] = await d
    .select({
      id: cases.id,
      displayTitle: cases.displayTitle,
      summary: cases.summary,
      location: cases.location,
      occurredYear: cases.occurredYear,
      isProvisional: cases.isProvisional,
    })
    .from(cases)
    .where(and(eq(cases.id, caseId), isNull(cases.mergedInto)));
  if (!c) return null;

  const people = await d
    .select({ name: casePeople.name, role: casePeople.role })
    .from(casePeople)
    .where(eq(casePeople.caseId, caseId));

  const rows = await d
    .select({
      coverageId: coverage.id,
      mediaId: mediaItems.id,
      sourceId: sources.id,
      sourceName: sources.name,
      title: mediaItems.title,
      overview: mediaItems.overview,
      stillPath: mediaItems.stillPath,
      kind: mediaItems.kind,
      releasedAt: mediaItems.releasedAt,
      status: coverage.status,
      confidence: coverage.confidence,
      seasonNumber: mediaItems.seasonNumber,
      episodeNumber: mediaItems.episodeNumber,
      caseScope: sources.caseScope,
    })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
    .where(
      and(
        eq(coverage.caseId, caseId),
        ne(coverage.status, "rejected"),
        isNull(mediaItems.duplicateOf),
      ),
    );

  const covered = rows
    .map((r) => ({
      ...r,
      status: r.status === "confirmed" ? ("confirmed" as const) : ("proposed" as const),
      releasedAt: r.releasedAt ? iso(r.releasedAt) : null,
    }))
    .sort((a, b) => ((a.releasedAt ?? "") < (b.releasedAt ?? "") ? 1 : -1));

  return { case: c, people, coverage: covered };
}
