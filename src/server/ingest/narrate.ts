import { eq, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { loadHeatOrder, loadStoryInputs } from "../story-data";
import { recordUsage, remainingNeurons } from "./ai-budget";
import type { Db } from "../coverage-points";
import type { StoryInput } from "../story-data";
import type { NarrationInput } from "@/lib/narration";
import { db } from "@/db";
import { storyNarration, watchlist } from "@/db/schema";
import {
  NARRATION_MAX_TOKENS,
  NARRATION_MODEL,
  NARRATION_PROMPT_VERSION,
  NARRATION_SCHEMA,
  narrationCeiling,
  narrationInputHash,
  narrationPrompt,
  neuronsUsed,
  validateNarration,
} from "@/lib/narration";
import { classifyTellings } from "@/lib/story";

/**
 * The NARRATION phase of ingest (ADR-0007).
 *
 * After extraction, each Story whose telling set changed since it was last
 * narrated gets ONE model call: spans, chapter titles and loglines, and the
 * tiered recap. The result is validated and cached in `story_narration`.
 * Readers only ever read that cache — nothing on a page calls the model.
 *
 * Order: stories an editor asked to regenerate, then followed stories (most
 * followers first), then by Heat. Bounded per run and by the shared daily
 * neuron budget; whatever is left waits for the next cron.
 */

/** Model calls per cron run. Seven runs a day; the neuron share is the real cap. */
export const NARRATIONS_PER_RUN = 4;

/** Failures for one telling set before it waits for the set to change. */
export const MAX_ATTEMPTS = 3;

export type Narrator = (prompt: { system: string; user: string }) => Promise<unknown>;

/** A narrator over any Workers AI binding — the Worker's, or a script's proxy. */
export const aiNarrator =
  (ai: Pick<Ai, "run">): Narrator =>
  async (prompt) =>
    await ai.run(
      NARRATION_MODEL as never,
      {
        messages: [
          { role: "system", content: prompt.system },
          { role: "user", content: prompt.user },
        ],
        response_format: { type: "json_schema", json_schema: NARRATION_SCHEMA },
        max_tokens: NARRATION_MAX_TOKENS,
        temperature: 0.3,
      } as never,
    );

export const workersAiNarrator: Narrator = (prompt) => aiNarrator(env.AI)(prompt);

export interface NarrateReport {
  /** Stories whose cached narration is missing or stale. */
  stale: number;
  generated: number;
  failed: number;
  /** Fields the validator dropped across this run's drafts. */
  rejectedFields: number;
  neurons: number;
  budgetExhausted: boolean;
}

export interface NarrateOptions {
  now?: Date;
  /** Injected in tests: Workers AI has no local implementation. */
  narrator?: Narrator;
  maxCalls?: number;
  /** Narrate only this Story (the Cutting Room's regenerate). */
  caseId?: string;
  d?: Db;
}

/** A docuseries' episodes share a group; per-season scope groups by season. */
function groupOf(t: StoryInput["tellings"][number]): string | null {
  if (t.caseScope === "series") return t.sourceName;
  if (t.caseScope === "season") return `${t.sourceName} S${t.seasonNumber ?? 0}`;
  return null;
}

export function narrationInputFor(input: StoryInput): NarrationInput {
  return {
    caseTitle: input.case.displayTitle,
    occurredYear: input.case.occurredYear,
    people: input.people,
    tellings: input.tellings
      .filter((t) => t.status === "confirmed")
      .map((t) => ({
        mediaId: t.mediaId,
        sourceName: t.sourceName,
        title: t.title,
        overview: t.overview,
        releasedAt: t.releasedAt,
        seasonNumber: t.seasonNumber,
        episodeNumber: t.episodeNumber,
        group: groupOf(t),
      })),
  };
}

export async function narrateStories(opts: NarrateOptions = {}): Promise<NarrateReport> {
  const d = opts.d ?? db();
  const now = opts.now ?? new Date();
  const narrator = opts.narrator ?? workersAiNarrator;
  const maxCalls = opts.maxCalls ?? NARRATIONS_PER_RUN;
  const report: NarrateReport = {
    stale: 0,
    generated: 0,
    failed: 0,
    rejectedFields: 0,
    neurons: 0,
    budgetExhausted: false,
  };

  const [inputs, rows, followers, heat] = await Promise.all([
    loadStoryInputs(d, opts.caseId ? [opts.caseId] : undefined),
    d.select().from(storyNarration),
    d
      .select({ caseId: watchlist.caseId, n: sql<number>`count(*)` })
      .from(watchlist)
      .groupBy(watchlist.caseId),
    loadHeatOrder(d),
  ]);
  const row = new Map(rows.map((r) => [r.caseId, r]));
  const followCount = new Map(followers.map((f) => [f.caseId, f.n]));
  const heatRank = new Map(heat.map((id, i) => [id, i]));

  const queue = [...inputs.values()]
    .map((input) => {
      const nInput = narrationInputFor(input);
      return { input, nInput, hash: narrationInputHash(nInput), prev: row.get(input.case.id) };
    })
    .filter(({ nInput, hash, prev }) => {
      if (!nInput.tellings.some((t) => t.overview)) return false;
      if (prev?.requestedAt) return true;
      if (prev?.inputHash === hash) return false;
      // Failing for this exact telling set: wait for it to change.
      return !(prev?.attemptedHash === hash && prev.attempts >= MAX_ATTEMPTS);
    })
    .sort(
      (a, b) =>
        (a.prev?.requestedAt ? 0 : 1) - (b.prev?.requestedAt ? 0 : 1) ||
        (followCount.get(b.input.case.id) ?? 0) - (followCount.get(a.input.case.id) ?? 0) ||
        (heatRank.get(a.input.case.id) ?? Infinity) - (heatRank.get(b.input.case.id) ?? Infinity),
    );
  report.stale = queue.length;

  for (const item of queue.slice(0, maxCalls)) {
    const caseId = item.input.case.id;
    const prompt = narrationPrompt(item.nInput);
    const ceiling = narrationCeiling(prompt);
    if ((await remainingNeurons(d, now, "narrate")) < ceiling) {
      report.budgetExhausted = true;
      break;
    }

    let raw: unknown;
    try {
      raw = await narrator(prompt);
    } catch (err) {
      // The call may or may not have been metered; count it as if it was.
      await recordUsage(d, now, "narrate", 1, ceiling);
      report.neurons += ceiling;
      await recordFailure(d, caseId, item.hash, item.prev, errorText(err));
      report.failed++;
      continue;
    }
    const neurons = neuronsUsed(raw, ceiling);
    await recordUsage(d, now, "narrate", 1, neurons);
    report.neurons += neurons;

    // The heuristic is the floor every AI span is checked against.
    const heuristic = classifyTellings(
      item.input.tellings.filter((t) => t.status === "confirmed"),
    ).map((t) => ({ mediaId: t.mediaId, opens: t.opens, reaches: t.reaches }));
    const valid = validateNarration(raw, item.nInput, heuristic);
    if (!valid) {
      await recordFailure(d, caseId, item.hash, item.prev, "response was not the schema");
      report.failed++;
      continue;
    }

    const values = {
      inputHash: item.hash,
      model: NARRATION_MODEL,
      promptVersion: NARRATION_PROMPT_VERSION,
      draft: valid.draft,
      rejected: valid.rejected,
      generatedAt: now,
      neurons,
      attemptedHash: item.hash,
      attempts: 0,
      lastError: null,
      requestedAt: null,
    };
    // Only the draft columns: `edits` is the editor's and is never touched.
    await d
      .insert(storyNarration)
      .values({ caseId, ...values })
      .onConflictDoUpdate({ target: storyNarration.caseId, set: values });
    report.generated++;
    report.rejectedFields += valid.rejected.length;
  }
  return report;
}

async function recordFailure(
  d: Db,
  caseId: string,
  hash: string,
  prev: typeof storyNarration.$inferSelect | undefined,
  error: string,
) {
  const attempts = prev?.attemptedHash === hash ? prev.attempts + 1 : 1;
  const values = {
    attemptedHash: hash,
    attempts,
    lastError: error.slice(0, 300),
    requestedAt: null,
  };
  await d
    .insert(storyNarration)
    .values({ caseId, ...values })
    .onConflictDoUpdate({ target: storyNarration.caseId, set: values });
  console.error(`[narrate] ${caseId} failed (${attempts}/${MAX_ATTEMPTS}): ${error}`);
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The Cutting Room's regenerate: queue the Story first in the next run. */
export async function requestRegeneration(d: Db, caseId: string, now: Date): Promise<void> {
  await d
    .insert(storyNarration)
    .values({ caseId, requestedAt: now })
    .onConflictDoUpdate({ target: storyNarration.caseId, set: { requestedAt: now } });
}

/** For tests and the editor: the raw row. */
export async function narrationRow(d: Db, caseId: string) {
  const [r] = await d.select().from(storyNarration).where(eq(storyNarration.caseId, caseId));
  return r ?? null;
}
