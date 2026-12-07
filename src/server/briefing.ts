import { createServerFn } from "@tanstack/react-start";
import { requireUser } from "./auth";
import { loadCaseMeta, loadCoveragePoints } from "./coverage-points";
import { loadReaderContext, loadStoryInputs, readerFor } from "./story-data";
import type { CaseMeta } from "./coverage-points";
import type { Period, SourceArrival, SourceRecord } from "@/lib/convergence";
import type { PickYourTelling } from "@/lib/broke-wide";
import type { Redacted } from "@/lib/spoiler-shield";
import type { StoryView } from "@/lib/story";
import { db } from "@/db";
import { pickYourTelling } from "@/lib/broke-wide";
import {
  convergencesSince,
  effectivePeriod,
  groupByCase,
  isPeriod,
  periodStart,
  sourceRecords,
  waves,
} from "@/lib/convergence";
import { toCard } from "@/lib/shelf";
import { buildStory } from "@/lib/story";

/**
 * The Convergence briefing (ADR-0004), presented as Broke Wide (ADR-0006).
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
  /** The opening telling's first sentence, shielded for this reader. */
  logline: Redacted;
  following: boolean;
}

export interface Briefing {
  period: Period;
  /** Set when no period was chosen and the default window was empty: the
   *  page shows `period` instead, and says so. */
  fellBackFrom: Period | null;
  since: string | null;
  today: string;
  items: Array<BriefingItem>;
  /** Over the same Convergences as `items`, so the two always agree. */
  records: Array<SourceRecord>;
  /** Distinct Cases with any confirmed Coverage released in the period — the
   *  base rate the converged count should be read against. */
  casesCovered: number;
  /** The newest Convergence, told in full with "pick your telling". */
  lead: { item: BriefingItem; story: StoryView; pick: PickYourTelling | null } | null;
}

/** Enough for any realistic period; the card list is not paginated. */
const MAX_ITEMS = 60;

export const getBriefing = createServerFn({ method: "GET" })
  // No period means "whatever is worth showing": the default window, or the
  // nearest wider one with something in it.
  .validator((period: unknown): Period | null => (isPeriod(period) ? period : null))
  .handler(async ({ data: requested }): Promise<Briefing> => {
    const user = await requireUser();
    const d = db();
    const today = new Date().toISOString().slice(0, 10);
    const points = await loadCoveragePoints(d);
    const { period, fellBackFrom } = effectivePeriod(points, requested, today);
    const since = periodStart(period, today);

    const all = convergencesSince(points, since);
    const shown = all.slice(0, MAX_ITEMS);
    const ids = [...new Set(shown.map((c) => c.caseId))];
    const [meta, inputs, ctx] = await Promise.all([
      loadCaseMeta(d, ids),
      loadStoryInputs(d, ids),
      loadReaderContext(d, user.id),
    ]);
    const byCase = groupByCase(points);
    const stories = new Map<string, StoryView>();
    for (const [id, input] of inputs) {
      stories.set(
        id,
        buildStory({
          ...input,
          waves: waves(byCase.get(id) ?? []),
          reader: readerFor(ctx, id),
        }),
      );
    }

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
          logline: (() => {
            const story = stories.get(caseId);
            return story ? toCard(story).logline : [];
          })(),
          following: ctx.follows.has(caseId),
        },
      ];
    });

    const leadItem = items.at(0);
    const leadStory = leadItem ? stories.get(leadItem.case.id) : undefined;
    const leadInput = leadItem ? inputs.get(leadItem.case.id) : undefined;
    const lead =
      leadItem && leadStory && leadInput
        ? {
            item: leadItem,
            story: leadStory,
            pick: pickYourTelling(
              leadInput.tellings.filter((t) => t.status === "confirmed"),
              leadItem.points.map((p) => p.mediaId),
            ),
          }
        : null;

    const casesCovered = new Set(
      points.filter((p) => since === null || p.releasedAt >= since).map((p) => p.caseId),
    ).size;

    return {
      period,
      fellBackFrom,
      since,
      today,
      items,
      records: sourceRecords(all),
      casesCovered,
      lead,
    };
  });
