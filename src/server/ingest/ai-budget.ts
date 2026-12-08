import { eq, sql } from "drizzle-orm";
import type { Db } from "../coverage-data";
import { aiUsage } from "@/db/schema";

/**
 * The daily Workers AI budget for extraction. The free allocation is 10,000
 * neurons per UTC day; a call over it fails on the free plan and bills on the
 * paid one, so the crons stop well short of it.
 *
 * Extraction may use 7,000 a day — ~330 episode calls at an estimated ~21
 * neurons, so a catalogue backfill of ~2,300 calls drains in about a week.
 * The remaining headroom covers estimation error: extraction records an
 * estimate, not the metered figure.
 *
 * The ledger (`ai_usage`, day × purpose) also has rows for `narrate`, from
 * when AI narration ran (ADR-0007, superseded by ADR-0009). Those still count
 * toward the ceiling on the day they were spent, and nothing writes them now.
 */
export const DAILY_NEURON_CEILING = 9_000;
export const DAILY_SHARE: Record<"extract", number> = { extract: 7_000 };

export type Purpose = keyof typeof DAILY_SHARE;

/** The allocation resets at 00:00 UTC, so days are UTC dates. */
export const utcDay = (now: Date) => now.toISOString().slice(0, 10);

export async function usageToday(d: Db, now: Date): Promise<{ extract: number; total: number }> {
  const rows = await d
    .select({ purpose: aiUsage.purpose, neurons: aiUsage.neurons })
    .from(aiUsage)
    .where(eq(aiUsage.day, utcDay(now)));
  let extract = 0;
  let total = 0;
  for (const r of rows) {
    total += r.neurons;
    if (r.purpose === "extract") extract += r.neurons;
  }
  return { extract, total };
}

/** Neurons `purpose` may still spend today. */
export async function remainingNeurons(d: Db, now: Date, purpose: Purpose): Promise<number> {
  const used = await usageToday(d, now);
  return Math.max(
    0,
    Math.min(DAILY_SHARE[purpose] - used.extract, DAILY_NEURON_CEILING - used.total),
  );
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
