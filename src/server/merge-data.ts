import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { recomputeHeatInputs } from "./ingest/heat";
import type { Db } from "./coverage-points";
import { cases, coverage, graphAudit, watchlist } from "@/db/schema";

/**
 * Merge and its undo, as plain functions over Drizzle so the integration
 * suite runs them on real D1 (merge.ts wraps them as server functions).
 *
 * A Merge moves the loser's Coverage to the survivor and sets
 * `merged_into`; nothing is deleted, which is what makes it reversible
 * (ADR-0001, ADR-0002). Undo moves back exactly the Coverage the merge moved
 * — not anything linked to the survivor since — by the ids in the audit row.
 */

export interface MergeAuditDetail {
  before: { mergedInto: null };
  after: { mergedInto: string };
  movedCoverage: Array<string>;
  /** Readers who followed only the loser, given a follow of the survivor. */
  copiedFollows?: Array<string>;
}

export async function mergeInto(
  d: Db,
  actorId: string,
  loserId: string,
  survivorId: string,
  now: Date,
): Promise<{ moved: number; auditId: string }> {
  if (loserId === survivorId) throw new Error("Cannot merge a case into itself");
  // Both ends must be live. The queue is a snapshot, so a second tab (or a
  // second person) can try to merge into a Case that has since been merged
  // away — which would park Coverage on a Case that never surfaces.
  const live = await d
    .select({ id: cases.id })
    .from(cases)
    .where(and(inArray(cases.id, [loserId, survivorId]), isNull(cases.mergedInto)));
  if (live.length !== 2) throw new Error("One of these cases no longer exists or was merged");

  const moved = await d
    .update(coverage)
    .set({ caseId: survivorId })
    .where(eq(coverage.caseId, loserId))
    .returning({ id: coverage.id });

  // Following follows the story: someone who followed the loser now follows
  // the survivor. Their own row on the loser stays, for an undo.
  const followers = await d
    .select({
      userId: watchlist.userId,
      addedAt: watchlist.addedAt,
      lastSeenAt: watchlist.lastSeenAt,
    })
    .from(watchlist)
    .where(eq(watchlist.caseId, loserId));
  const copied: Array<string> = [];
  for (const f of followers) {
    const added = await d
      .insert(watchlist)
      .values({
        userId: f.userId,
        caseId: survivorId,
        addedAt: f.addedAt,
        lastSeenAt: f.lastSeenAt,
      })
      .onConflictDoNothing()
      .returning({ userId: watchlist.userId });
    if (added.length > 0) copied.push(f.userId);
  }

  await d
    .update(cases)
    .set({ mergedInto: survivorId, updatedAt: now })
    .where(eq(cases.id, loserId));

  const auditId = `ga_merge_${loserId}_${now.getTime()}`;
  const detail: MergeAuditDetail = {
    before: { mergedInto: null },
    after: { mergedInto: survivorId },
    movedCoverage: moved.map((m) => m.id),
    copiedFollows: copied,
  };
  await d.insert(graphAudit).values({
    id: auditId,
    entityType: "case",
    entityId: loserId,
    action: "merge",
    actorId,
    detail,
    at: now,
  });
  // Heat inputs are per-Case aggregates over Coverage, which just moved.
  await recomputeHeatInputs();
  return { moved: moved.length, auditId };
}

export async function undoMerge(d: Db, actorId: string, auditId: string, now: Date): Promise<void> {
  const [audit] = await d.select().from(graphAudit).where(eq(graphAudit.id, auditId));
  if (!audit || audit.action !== "merge") throw new Error("Not a merge audit entry");
  const [loser] = await d
    .select({ mergedInto: cases.mergedInto })
    .from(cases)
    .where(eq(cases.id, audit.entityId));
  if (!loser?.mergedInto) throw new Error("This merge has already been undone");
  const detail = audit.detail as Partial<MergeAuditDetail> | null;
  const survivorId = detail?.after?.mergedInto ?? loser.mergedInto;

  const moved = detail?.movedCoverage ?? [];
  for (let i = 0; i < moved.length; i += 50) {
    await d
      .update(coverage)
      .set({ caseId: audit.entityId })
      .where(inArray(coverage.id, moved.slice(i, i + 50)));
  }
  // Drop only the follows the merge itself created.
  const copied = detail?.copiedFollows ?? [];
  if (copied.length > 0)
    await d
      .delete(watchlist)
      .where(and(eq(watchlist.caseId, survivorId), inArray(watchlist.userId, copied)));

  await d
    .update(cases)
    .set({ mergedInto: null, updatedAt: now })
    .where(eq(cases.id, audit.entityId));
  await d.insert(graphAudit).values({
    id: `ga_unmerge_${audit.entityId}_${now.getTime()}`,
    entityType: "case",
    entityId: audit.entityId,
    action: "reverse",
    actorId,
    detail: { reversed: auditId },
    at: now,
  });
  await recomputeHeatInputs();
}

export interface RecentMerge {
  auditId: string;
  at: string;
  loserTitle: string;
  survivorTitle: string;
  movedCount: number;
}

/**
 * Merges still in effect, newest first — where Undo lives. For a loser
 * merged, undone and merged again, only the latest merge row counts; ties on
 * the second-resolution `at` break by the row id, which embeds milliseconds.
 */
export async function recentMerges(d: Db, limit = 20): Promise<Array<RecentMerge>> {
  const rows = await d.all<{
    auditId: string;
    at: number;
    loserTitle: string;
    survivorTitle: string;
    detail: string | null;
  }>(sql`
    SELECT ga.id AS auditId, ga.at AS at, l.display_title AS loserTitle,
           s.display_title AS survivorTitle, ga.detail AS detail
    FROM graph_audit ga
    JOIN cases l ON l.id = ga.entity_id
    JOIN cases s ON s.id = l.merged_into
    WHERE ga.entity_type = 'case' AND ga.action = 'merge'
      AND ga.id = (
        SELECT g2.id FROM graph_audit g2
        WHERE g2.entity_id = ga.entity_id AND g2.action = 'merge'
        ORDER BY g2.at DESC, g2.id DESC
        LIMIT 1
      )
    ORDER BY ga.at DESC
    LIMIT ${limit}
  `);
  return rows.map((r) => {
    let moved = 0;
    try {
      moved =
        (r.detail ? (JSON.parse(r.detail) as MergeAuditDetail) : null)?.movedCoverage?.length ?? 0;
    } catch {
      moved = 0;
    }
    return {
      auditId: r.auditId,
      at: new Date(r.at * 1000).toISOString(),
      loserTitle: r.loserTitle,
      survivorTitle: r.survivorTitle,
      movedCount: moved,
    };
  });
}
