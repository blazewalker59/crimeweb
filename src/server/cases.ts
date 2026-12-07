import { createServerFn } from "@tanstack/react-start";
import { desc, isNull, sql } from "drizzle-orm";
import { requireUser } from "./auth";
import { loadCoveragePoints, loadDossier, resolveCaseId } from "./coverage-points";
import type { DossierData } from "./coverage-points";
import type { Wave } from "@/lib/convergence";
import { db } from "@/db";
import { cases } from "@/db/schema";
import { waves } from "@/lib/convergence";

/**
 * Cases ordered by Heat.
 *
 * Heat is computed at READ time from the two stored inputs, so it never goes
 * stale between cron runs — see docs/v2-schema.md and issue #11. The 7776000 is
 * the 90-day decay window in seconds, taken from the measured 50-day median
 * span between first and last coverage of the same case.
 *
 * Merged-away cases are excluded; reads follow `merged_into`.
 */
export const listCasesByHeat = createServerFn({ method: "GET" }).handler(async () => {
  await requireUser();
  const rows = await db()
    .select({
      id: cases.id,
      displayTitle: cases.displayTitle,
      summary: cases.summary,
      location: cases.location,
      occurredYear: cases.occurredYear,
      isProvisional: cases.isProvisional,
      lastCoverageAt: cases.lastCoverageAt,
      sourceCount90d: cases.sourceCount90d,
      heat: sql<number>`
        (1.0 + 2.0 * ${cases.sourceCount90d})
        * exp(-(unixepoch() - coalesce(${cases.lastCoverageAt}, 0)) / 7776000.0)
      `.as("heat"),
    })
    .from(cases)
    .where(isNull(cases.mergedInto))
    .orderBy(desc(sql`heat`));

  return rows;
});

export type DossierResult =
  | { kind: "moved"; caseId: string }
  | { kind: "missing" }
  | { kind: "found"; dossier: DossierData; waves: Array<Wave> };

/**
 * One Case's dossier: its people, every non-rejected Coverage link, and its
 * Waves (ADR-0004).
 *
 * A merged-away id answers `moved` with the survivor rather than 404ing: case
 * links are shareable, and a Merge must not break the ones already out there.
 */
export const getCaseDossier = createServerFn({ method: "GET" })
  .inputValidator((caseId: string) => String(caseId))
  .handler(async ({ data: caseId }): Promise<DossierResult> => {
    await requireUser();
    const d = db();
    const live = await resolveCaseId(d, caseId);
    if (live === null) return { kind: "missing" };
    if (live !== caseId) return { kind: "moved", caseId: live };

    const dossier = await loadDossier(d, live);
    if (!dossier) return { kind: "missing" };
    return { kind: "found", dossier, waves: waves(await loadCoveragePoints(d, live)) };
  });
