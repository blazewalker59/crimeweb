import { createServerFn } from "@tanstack/react-start";
import { requireUser } from "./auth";
import { loadCaseMeta, loadCoveragePoints } from "./coverage-points";
import type { CaseMeta } from "./coverage-points";
import type { Period, SourceArrival, SourceRecord } from "@/lib/convergence";
import { db } from "@/db";
import {
  DEFAULT_PERIOD,
  convergencesSince,
  isPeriod,
  periodStart,
  sourceRecords,
} from "@/lib/convergence";

/**
 * The Convergence briefing (ADR-0004).
 *
 * The timeline answers "what aired"; Heat answers "what is hot". Neither says
 * what the product's core signal looked like as an EVENT: which Cases just
 * pulled in a second or third Source, who covered them first, and how long
 * the rest took to follow. That is what this surface is for.
 */

export interface BriefingPoint {
  mediaId: string;
  sourceName: string;
  title: string;
  releasedAt: string;
}

export interface BriefingItem {
  case: CaseMeta;
  start: string;
  end: string;
  convergedAt: string;
  arrivals: Array<SourceArrival>;
  points: Array<BriefingPoint>;
  revivalAfterDays: number | null;
}

export interface Briefing {
  period: Period;
  since: string | null;
  today: string;
  items: Array<BriefingItem>;
  /** Over the same Convergences as `items`, so the two always agree. */
  records: Array<SourceRecord>;
  /** Distinct Cases with any confirmed Coverage released in the period — the
   *  base rate the converged count should be read against. */
  casesCovered: number;
}

/** Enough for any realistic period; the card list is not paginated. */
const MAX_ITEMS = 60;

export const getBriefing = createServerFn({ method: "GET" })
  .inputValidator((period: unknown): Period => (isPeriod(period) ? period : DEFAULT_PERIOD))
  .handler(async ({ data: period }): Promise<Briefing> => {
    await requireUser();
    const d = db();
    const today = new Date().toISOString().slice(0, 10);
    const since = periodStart(period, today);

    const points = await loadCoveragePoints(d);
    const all = convergencesSince(points, since);
    const shown = all.slice(0, MAX_ITEMS);
    const meta = await loadCaseMeta(d, [...new Set(shown.map((c) => c.caseId))]);

    const items = shown.flatMap(({ caseId, wave }): Array<BriefingItem> => {
      const c = meta.get(caseId);
      if (!c || wave.convergedAt === null) return [];
      return [
        {
          case: c,
          start: wave.start,
          end: wave.end,
          convergedAt: wave.convergedAt,
          arrivals: wave.arrivals,
          points: wave.points.map((p) => ({
            mediaId: p.mediaId,
            sourceName: p.sourceName,
            title: p.title,
            releasedAt: p.releasedAt,
          })),
          revivalAfterDays: wave.revivalAfterDays,
        },
      ];
    });

    const casesCovered = new Set(
      points.filter((p) => since === null || p.releasedAt >= since).map((p) => p.caseId),
    ).size;

    return { period, since, today, items, records: sourceRecords(all), casesCovered };
  });
