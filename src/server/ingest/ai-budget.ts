import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../coverage-points";
import { aiUsage } from "@/db/schema";

/**
 * One daily Workers AI budget for everything the crons ask of the model
 * (ADR-0007). The free allocation is 10,000 neurons per UTC day; a call over
 * it fails on the free plan and bills on the paid one, so the crons stop
 * short of it.
 *
 * - CEILING (9,000) leaves 10% headroom for estimation error: extraction
 *   records an estimate, not the metered figure.
 * - Extraction runs first each cron, up to 7,000 — ~330 episode calls at an
 *   estimated ~21 neurons, so the catalogue backfill's ~2,300 calls still
 *   drain in about a week.
 * - Narration gets the other 2,000: ~25 typical stories a day (~75 neurons
 *   each), ≥9 even if every call hit its ~205-neuron ceiling.
 *
 * Each purpose stops at its own share AND at the shared ceiling, so a heavy
 * extraction day can only starve narration, never push past the allocation.
 */
export const DAILY_NEURON_CEILING = 9_000;
export const DAILY_SHARE: Record<"extract" | "narrate", number> = {
  extract: 7_000,
  narrate: 2_000,
};

export type Purpose = keyof typeof DAILY_SHARE;

/** The allocation resets at 00:00 UTC, so days are UTC dates. */
export const utcDay = (now: Date) => now.toISOString().slice(0, 10);

export async function usageToday(d: Db, now: Date): Promise<Record<Purpose, number>> {
  const rows = await d
    .select({ purpose: aiUsage.purpose, neurons: aiUsage.neurons })
    .from(aiUsage)
    .where(eq(aiUsage.day, utcDay(now)));
  const out: Record<Purpose, number> = { extract: 0, narrate: 0 };
  for (const r of rows) out[r.purpose] += r.neurons;
  return out;
}

/** Neurons `purpose` may still spend today. */
export async function remainingNeurons(d: Db, now: Date, purpose: Purpose): Promise<number> {
  const used = await usageToday(d, now);
  const total = used.extract + used.narrate;
  return Math.max(0, Math.min(DAILY_SHARE[purpose] - used[purpose], DAILY_NEURON_CEILING - total));
}

export async function recordUsage(
  d: Db,
  now: Date,
  purpose: Purpose,
  calls: number,
  neurons: number,
): Promise<void> {
  if (calls <= 0 && neurons <= 0) return;
  await d
    .insert(aiUsage)
    .values({ day: utcDay(now), purpose, calls, neurons })
    .onConflictDoUpdate({
      target: [aiUsage.day, aiUsage.purpose],
      set: {
        calls: sql`${aiUsage.calls} + ${calls}`,
        neurons: sql`${aiUsage.neurons} + ${neurons}`,
      },
    });
}

/** For tests and reports: one day's row for a purpose. */
export async function usageRow(d: Db, day: string, purpose: Purpose) {
  const [row] = await d
    .select()
    .from(aiUsage)
    .where(and(eq(aiUsage.day, day), eq(aiUsage.purpose, purpose)));
  return row ?? null;
}
