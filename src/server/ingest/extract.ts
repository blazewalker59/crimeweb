import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { env } from "cloudflare:workers";
import { FILMS_SOURCE } from "./catalogue";
import { groupKey, groupPrompt, isGenericTitle } from "./classify";
import { MODEL_SCHEMA, MODEL_SYSTEM, normName, normTitle, parseExtraction } from "./parse";
import type { CaseScope } from "./catalogue";
import type { Extracted } from "./parse";
import { db } from "@/db";
import { estimateTokens, neuronsFor } from "@/lib/narration";
import { followMergeChain } from "@/lib/merge-chain";
import { casePeople, cases, coverage, mediaItems, sources } from "@/db/schema";

/**
 * The EXTRACTION phase of ingest.
 *
 * Replaces the v1 fuzzy matcher (ADR-0003), which had no usable operating
 * point: 19% precision at 55% recall, or 100% at 18%. It scored the Menendez
 * pair at zero despite Dateline and 20/20 sharing the literal string "The
 * Menendez Brothers", because its extractor returned no names for one and the
 * garbage term "freedom latest" for the other.
 *
 * An LLM reads title + overview and emits structured Case attributes;
 * resolution then runs over those attributes rather than over raw strings.
 * Links at or above CONFIRM_THRESHOLD apply automatically; anything below is
 * written as `proposed` for a human to judge in the correction surface.
 *
 * Granularity follows the Source's case scope (ADR-0005):
 *  - `episode` — one model call per item (Dateline, Forensic Files, films).
 *  - `series` / `season` — ONE model call per docuseries (or season), over
 *    the series overview plus every episode, and every episode attaches to
 *    the one resulting Case. Episodes that arrive later inherit the group's
 *    existing link without another call.
 */

const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

/** At or above this, a Coverage link applies without human review. */
const CONFIRM_THRESHOLD = 0.75;

/**
 * Model calls one run may make. Bounded for the Worker's limits (1,000 D1
 * queries per invocation; each call costs ~7) and for cost: ~15 neurons per
 * episode call, ~45 per docuseries call, against 10,000 free per day.
 * Leftovers stay `pending` and the next run picks them up.
 */
export const DEFAULT_LLM_BUDGET = 60;

/** Items one run may settle, including ones that need no model call
 *  (duplicates, docuseries episodes inheriting their group's link). */
const DEFAULT_ITEM_CAP = 200;

/** Episodes put in front of the model for one docuseries call. */
const GROUP_PROMPT_EPISODES = 40;

export type Extractor = (title: string, overview: string | null) => Promise<Extracted | null>;

export async function extractOne(
  title: string,
  overview: string | null,
): Promise<Extracted | null> {
  const raw = await env.AI.run(
    MODEL as never,
    {
      messages: [
        { role: "system", content: MODEL_SYSTEM },
        { role: "user", content: `Title: ${title}\nOverview: ${overview ?? "(none)"}` },
      ],
      response_format: { type: "json_schema", json_schema: MODEL_SCHEMA },
    } as never,
  );
  return parseExtraction(raw);
}

export interface ExtractReport {
  processed: number;
  failed: number;
  llmCalls: number;
  casesCreated: number;
  provisional: number;
  coverageConfirmed: number;
  coverageProposed: number;
  duplicatesFlagged: number;
  /** Docuseries episodes attached to their group's existing Case, no call. */
  inherited: number;
  /** Estimated Workers AI neurons spent, for the daily ledger (ADR-0007). */
  neurons: number;
}

/**
 * The most one extraction call can cost: a docuseries call's ~6,000-char
 * prompt plus its short JSON answer, ~45 neurons. The worker sizes each run's
 * call budget by this against the day's remaining share.
 */
export const MAX_EXTRACT_CALL_NEURONS = 45;

/** Estimated neurons for one call: prompt length plus a ~150-token answer. */
export function extractionNeurons(title: string, overview: string | null): number {
  const chars = MODEL_SYSTEM.length + JSON.stringify(MODEL_SCHEMA).length + title.length;
  return neuronsFor(estimateTokens(chars + (overview?.length ?? 0)) + 20, 150);
}

export interface ExtractOptions {
  llmBudget?: number;
  itemCap?: number;
  now?: Date;
  /** Injected in tests: Workers AI has no local implementation. */
  extractor?: Extractor;
}

interface PendingItem {
  id: string;
  sourceId: string;
  tmdbId: number;
  title: string;
  overview: string | null;
  releasedAt: Date | null;
  seasonNumber: number | null;
  caseScope: CaseScope;
  sourceName: string;
  sourceOverview: string | null;
}

class Run {
  readonly d = db();
  readonly handled = new Set<string>();
  llmLeft: number;
  readonly report: ExtractReport = {
    processed: 0,
    failed: 0,
    llmCalls: 0,
    casesCreated: 0,
    provisional: 0,
    coverageConfirmed: 0,
    coverageProposed: 0,
    duplicatesFlagged: 0,
    inherited: 0,
    neurons: 0,
  };

  constructor(
    readonly now: Date,
    readonly extractor: Extractor,
    llmBudget: number,
  ) {
    this.llmLeft = llmBudget;
  }

  async callModel(title: string, overview: string | null): Promise<Extracted | null> {
    this.llmLeft--;
    this.report.llmCalls++;
    this.report.neurons += extractionNeurons(title, overview);
    try {
      const out = await this.extractor(title, overview);
      if (!out) console.error(`[extract] unparseable response for "${title}"`);
      return out;
    } catch (err) {
      console.error(
        `[extract] AI call threw for "${title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  }
}

export async function extractPending(opts: ExtractOptions = {}): Promise<ExtractReport> {
  const run = new Run(
    opts.now ?? new Date(),
    opts.extractor ?? extractOne,
    opts.llmBudget ?? DEFAULT_LLM_BUDGET,
  );
  const itemCap = opts.itemCap ?? DEFAULT_ITEM_CAP;

  // Newest first: the daily episodes of a flagship show should not queue
  // behind a 400-episode back-catalogue backfill.
  const pending: Array<PendingItem> = await run.d
    .select({
      id: mediaItems.id,
      sourceId: mediaItems.sourceId,
      tmdbId: mediaItems.tmdbId,
      title: mediaItems.title,
      overview: mediaItems.overview,
      releasedAt: mediaItems.releasedAt,
      seasonNumber: mediaItems.seasonNumber,
      caseScope: sources.caseScope,
      sourceName: sources.name,
      sourceOverview: sources.overview,
    })
    .from(mediaItems)
    .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
    .where(eq(mediaItems.extractionStatus, "pending"))
    .orderBy(sql`${mediaItems.releasedAt} IS NULL`, desc(mediaItems.releasedAt), asc(mediaItems.id))
    .limit(itemCap);

  for (const item of pending) {
    if (run.handled.has(item.id)) continue;
    const key = groupKey(item.sourceId, item.caseScope, item.seasonNumber);
    const done = key ? await extractGroup(run, item, key) : await extractEpisode(run, item);
    if (done === "budget") break;
  }

  return run.report;
}

// ── Per-item (episode scope) ─────────────────────────────────────────────────

type Outcome = "ok" | "budget";

async function extractEpisode(run: Run, item: PendingItem): Promise<Outcome> {
  const { d, now, report } = run;

  // Within-source duplicate: same Source, same normalised title. 13% of the
  // v1 catalogue, 32 of them in The First 48. Checked before spending a model
  // call. Not for the films bucket (different films can share a title) nor
  // for identity-free titles like "Episode 3".
  if (item.sourceId !== FILMS_SOURCE.id && !isGenericTitle(item.title)) {
    const siblings = await d
      .select({ id: mediaItems.id, title: mediaItems.title })
      .from(mediaItems)
      .where(
        and(
          eq(mediaItems.sourceId, item.sourceId),
          ne(mediaItems.id, item.id),
          isNull(mediaItems.duplicateOf),
          eq(mediaItems.extractionStatus, "extracted"),
        ),
      );
    const dup = siblings.find((s) => normTitle(s.title) === normTitle(item.title));
    if (dup) {
      await d
        .update(mediaItems)
        .set({ duplicateOf: dup.id, extractionStatus: "extracted", extractedAt: now })
        .where(eq(mediaItems.id, item.id));
      run.handled.add(item.id);
      report.duplicatesFlagged++;
      report.processed++;
      return "ok";
    }
  }

  if (run.llmLeft <= 0) return "budget";
  const extracted = await run.callModel(item.title, item.overview);
  if (!extracted) {
    await markFailed(run, [item.id]);
    return "ok";
  }

  const caseId = await resolveOrMint(run, extracted, `case_${item.id}`, item.releasedAt);
  await attach(run, [item.id], caseId, extracted.confidence, statusFor(extracted.confidence));
  return "ok";
}

// ── Per-group (series and season scope) ─────────────────────────────────────

async function extractGroup(run: Run, item: PendingItem, key: string): Promise<Outcome> {
  const { d } = run;
  const inGroup = and(
    eq(mediaItems.sourceId, item.sourceId),
    item.caseScope === "season"
      ? item.seasonNumber === null
        ? isNull(mediaItems.seasonNumber)
        : eq(mediaItems.seasonNumber, item.seasonNumber)
      : undefined,
  );

  const pendingInGroup = (
    await d
      .select({ id: mediaItems.id })
      .from(mediaItems)
      .where(and(inGroup, eq(mediaItems.extractionStatus, "pending")))
  ).map((r) => r.id);

  // 1. The group already resolved: a later episode (a new season of Making a
  //    Murderer) joins the same Case without a model call. Human decisions
  //    stand — a confirmed link is inherited as confirmed. Rejected links are
  //    not inherited; if a human rejected every link, the group's Case was
  //    wrong, so these episodes are judged on their own instead.
  const [existing] = await d
    .select({ caseId: coverage.caseId, confidence: coverage.confidence, status: coverage.status })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .where(and(inGroup, ne(coverage.status, "rejected"), sql`${coverage.caseId} IS NOT NULL`))
    .orderBy(sql`${coverage.status} = 'confirmed' DESC`, desc(coverage.confidence))
    .limit(1);

  if (existing?.caseId) {
    // Merge moves Coverage, but a reversed merge moves it back; the chain is
    // the only safe way to land on a Case that surfaces.
    const live = await liveCase(run, existing.caseId);
    if (live) {
      const status = existing.status === "confirmed" ? "confirmed" : "proposed";
      await attach(run, pendingInGroup, live, existing.confidence ?? CONFIRM_THRESHOLD, status);
      run.report.inherited += pendingInGroup.length;
      return "ok";
    }
  }

  const rejectedOnly = await d
    .select({ id: coverage.id })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .where(and(inGroup, eq(coverage.status, "rejected")))
    .limit(1);
  if (rejectedOnly.length > 0) return await extractEpisode(run, item);

  // 2. First sight of this group: one call over the whole docuseries.
  if (run.llmLeft <= 0) return "budget";
  const episodes = await d
    .select({
      title: mediaItems.title,
      overview: mediaItems.overview,
      seasonNumber: mediaItems.seasonNumber,
    })
    .from(mediaItems)
    .where(inGroup)
    .orderBy(asc(mediaItems.seasonNumber), asc(mediaItems.episodeNumber))
    .limit(GROUP_PROMPT_EPISODES);
  const prompt = groupPrompt(
    item.sourceName,
    item.sourceOverview,
    episodes,
    item.caseScope === "season" ? item.seasonNumber : null,
  );
  const extracted = await run.callModel(prompt.title, prompt.overview);
  if (!extracted) {
    // Every pending episode shares the failure: retrying them one by one in
    // this run would spend the budget asking the same question.
    await markFailed(run, pendingInGroup);
    return "ok";
  }

  // Deterministic id per group: a run that dies between minting and linking
  // re-mints the same Case (a no-op) rather than a duplicate.
  const caseId = await resolveOrMint(run, extracted, `case_${key}`, item.releasedAt);
  await attach(run, pendingInGroup, caseId, extracted.confidence, statusFor(extracted.confidence));
  return "ok";
}

// ── Shared steps ─────────────────────────────────────────────────────────────

const statusFor = (confidence: number) =>
  confidence >= CONFIRM_THRESHOLD ? ("confirmed" as const) : ("proposed" as const);

async function liveCase(run: Run, caseId: string): Promise<string | null> {
  return await followMergeChain(caseId, async (id) => {
    const [row] = await run.d
      .select({ mergedInto: cases.mergedInto })
      .from(cases)
      .where(eq(cases.id, id));
    return row ? row.mergedInto : undefined;
  });
}

/**
 * Resolve onto an existing Case by named person, else mint one. Names are the
 * most available signal (~85% of items); location and year are present in
 * only 34% and 14%, so they cannot carry identity.
 *
 * With several names (a docuseries names victims, perpetrators and
 * investigators), the Case matching the MOST of them wins — the first hit
 * alone could be a shared surname on an unrelated Case.
 */
async function resolveOrMint(
  run: Run,
  extracted: Extracted,
  mintId: string,
  releasedAt: Date | null,
): Promise<string> {
  const { d, now, report } = run;
  const names = [
    ...new Set([...extracted.victims, ...extracted.perpetrators].map(normName)),
  ].filter(Boolean);

  if (names.length > 0) {
    const hits = await d
      .select({ caseId: casePeople.caseId })
      .from(casePeople)
      .where(inArray(sql`lower(${casePeople.name})`, names));
    // A hit may belong to a merged-away Case: Merge moves Coverage but not
    // people, so the loser's names still match. Count against the survivor.
    const tally = new Map<string, number>();
    for (const h of hits) {
      const live = await liveCase(run, h.caseId);
      if (live) tally.set(live, (tally.get(live) ?? 0) + 1);
    }
    const best = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) return best[0];
  }

  const isProvisional = names.length === 0 || extracted.confidence < 0.5;
  const created = await d
    .insert(cases)
    .values({
      id: mintId,
      displayTitle: extracted.caseTitle,
      location: extracted.location,
      occurredYear: extracted.year,
      isProvisional,
      enrichmentStatus: "none",
      lastCoverageAt: releasedAt,
      sourceCount90d: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: cases.id });
  if (created.length > 0) {
    report.casesCreated++;
    if (isProvisional) report.provisional++;
  }

  const people = (
    [
      ["victim", extracted.victims],
      ["perpetrator", extracted.perpetrators],
    ] as const
  ).flatMap(([role, list]) =>
    list.map((name) =>
      d
        .insert(casePeople)
        .values({
          id: `cp_${mintId}_${role}_${normName(name).replace(/\s/g, "_")}`,
          caseId: mintId,
          name,
          role,
          provenance: "llm",
        })
        .onConflictDoNothing(),
    ),
  );
  const [first, ...rest] = people;
  if (first) await d.batch([first, ...rest]);
  return mintId;
}

/** Link items to a Case and mark them extracted — one D1 batch. */
async function attach(
  run: Run,
  itemIds: Array<string>,
  caseId: string,
  confidence: number,
  status: "confirmed" | "proposed",
): Promise<void> {
  if (itemIds.length === 0) return;
  const { d, now, report } = run;
  const statements = itemIds.flatMap((id) => [
    d
      .insert(coverage)
      .values({
        id: `cov_${id}`,
        mediaItemId: id,
        caseId,
        confidence,
        provenance: "llm",
        status,
        createdAt: now,
      })
      .onConflictDoNothing(),
    d
      .update(mediaItems)
      .set({ extractionStatus: "extracted", extractedAt: now })
      .where(eq(mediaItems.id, id)),
  ]);
  const [first, ...rest] = statements;
  await d.batch([first!, ...rest]);

  for (const id of itemIds) run.handled.add(id);
  report.processed += itemIds.length;
  if (status === "confirmed") report.coverageConfirmed += itemIds.length;
  else report.coverageProposed += itemIds.length;
}

async function markFailed(run: Run, itemIds: Array<string>): Promise<void> {
  if (itemIds.length === 0) return;
  await run.d
    .update(mediaItems)
    .set({ extractionStatus: "failed", extractedAt: run.now })
    .where(inArray(mediaItems.id, itemIds));
  for (const id of itemIds) run.handled.add(id);
  run.report.failed += itemIds.length;
  run.report.processed += itemIds.length;
}
