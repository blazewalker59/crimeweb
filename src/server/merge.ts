import { createServerFn } from "@tanstack/react-start";
import { eq, sql } from "drizzle-orm";
import { requireUser } from "./auth";
import { mergeInto, recentMerges, undoMerge } from "./merge-data";
import type { RecentMerge } from "./merge-data";
import { db } from "@/db";
import { casePeople, cases, coverage, mediaItems, sources } from "@/db/schema";

/**
 * Merge (issue #26), for the Fix page.
 *
 * Merge is the primary correction operation on the case graph (ADR-0001).
 * It closes the gap extraction leaves: where two Media Items describe the same
 * incident but name it differently, extraction mints two Cases, and only a
 * human can see they are one.
 *
 * Candidates are suggested by shared person name — the same signal extraction
 * resolves on, applied across already-minted Cases rather than at ingest.
 */

export interface CoverageDetail {
  sourceName: string;
  mediaTitle: string;
  mediaOverview: string | null;
  releasedAt: string | null;
  status: string;
  confidence: number | null;
}

export interface MergeCandidate {
  caseId: string;
  displayTitle: string;
  summary: string | null;
  location: string | null;
  occurredYear: number | null;
  isProvisional: boolean;
  coverageCount: number;
  /** Victims and perpetrators, with role — the primary judgement material. */
  people: Array<{ name: string; role: string }>;
  /** The actual episodes behind the Case. Without these there is nothing to
   *  decide on: a title and a count cannot tell you whether two Cases are one
   *  incident, or whether a provisional Case is real. */
  coverage: Array<CoverageDetail>;
}

export interface MergePair {
  sharedName: string;
  left: MergeCandidate;
  right: MergeCandidate;
}

async function candidate(caseId: string): Promise<MergeCandidate | null> {
  const d = db();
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
    .where(eq(cases.id, caseId));
  if (!c) return null;

  const people = await d
    .select({ name: casePeople.name, role: casePeople.role })
    .from(casePeople)
    .where(eq(casePeople.caseId, caseId));

  const covs = await d
    .select({
      sourceName: sources.name,
      mediaTitle: mediaItems.title,
      mediaOverview: mediaItems.overview,
      releasedAt: mediaItems.releasedAt,
      status: coverage.status,
      confidence: coverage.confidence,
    })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
    .where(eq(coverage.caseId, caseId));

  return {
    caseId: c.id,
    displayTitle: c.displayTitle,
    summary: c.summary,
    location: c.location,
    occurredYear: c.occurredYear,
    isProvisional: c.isProvisional,
    coverageCount: covs.length,
    people: people.map((p) => ({ name: p.name, role: p.role })),
    coverage: covs.map((cv) => ({
      sourceName: cv.sourceName,
      mediaTitle: cv.mediaTitle,
      mediaOverview: cv.mediaOverview,
      releasedAt: cv.releasedAt ? cv.releasedAt.toISOString().slice(0, 10) : null,
      status: cv.status,
      confidence: cv.confidence,
    })),
  };
}

/**
 * Case pairs sharing a person name — the merge queue.
 *
 * Judging a merge needs both cases visible side by side, which no discovery
 * surface provides. That was variant B of the correction-surface prototype: it
 * lost as the primary surface, but it is the right shape for this decision.
 */
export const listMergeCandidates = createServerFn({ method: "GET" }).handler(
  async (): Promise<Array<MergePair>> => {
    await requireUser();
    const rows = await db().all<{ nm: string; ids: string }>(sql`
      SELECT lower(cp.name) AS nm, group_concat(DISTINCT cp.case_id) AS ids
      FROM case_people cp
      JOIN cases c ON c.id = cp.case_id AND c.merged_into IS NULL
      GROUP BY lower(cp.name)
      HAVING count(DISTINCT cp.case_id) > 1
      LIMIT 25
    `);

    const pairs: Array<MergePair> = [];
    for (const r of rows) {
      const [a, b] = r.ids.split(",");
      if (!a || !b) continue;
      const left = await candidate(a);
      const right = await candidate(b);
      if (left && right) pairs.push({ sharedName: r.nm, left, right });
    }
    return pairs;
  },
);

export type { RecentMerge } from "./merge-data";

/**
 * Merges that are still in effect, newest first — where Undo lives.
 *
 * `reverseMerge` existed from the start, but nothing called it, so in practice
 * a merge was permanent. ADR-0002 makes reversal the ENTIRE correction
 * mechanism; a reversal with no button is not one.
 */
export const listRecentMerges = createServerFn({ method: "GET" }).handler(
  async (): Promise<Array<RecentMerge>> => {
    await requireUser();
    return await recentMerges(db());
  },
);

/**
 * Merge `loser` into `survivor`: Coverage moves across, `merged_into` is set.
 * Nothing is deleted — reads follow the chain and merged-away Cases simply
 * never surface, which is what makes the merge reversible.
 */
export const mergeCases = createServerFn({ method: "POST" })
  .validator((input: { loserId: string; survivorId: string }) => ({
    loserId: String(input.loserId),
    survivorId: String(input.survivorId),
  }))
  .handler(async ({ data }) => {
    const user = await requireUser();
    const { moved } = await mergeInto(db(), user.id, data.loserId, data.survivorId, new Date());
    return { ok: true, moved };
  });

/** Undo a merge: exactly the Coverage it moved returns, `merged_into` is cleared. */
export const reverseMerge = createServerFn({ method: "POST" })
  .validator((auditId: string) => String(auditId))
  .handler(async ({ data: auditId }) => {
    const user = await requireUser();
    await undoMerge(db(), user.id, auditId, new Date());
    return { ok: true };
  });
