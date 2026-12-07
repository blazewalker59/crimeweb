import { eq, sql } from "drizzle-orm";
import { narrationInputFor, narrationRow } from "./ingest/narrate";
import { loadHeatOrder, loadStoryInputs } from "./story-data";
import type { Db } from "./coverage-points";
import type { Phase } from "@/lib/chapters";
import type { ChapterCopy, NarrationEdits, SpanClaim } from "@/lib/narration";
import { storyNarration, user, watchlist } from "@/db/schema";
import { PHASES, PHASE_TITLES, numeral } from "@/lib/chapters";
import {
  LIMITS,
  editWarnings,
  narrationInputHash,
  parseDraft,
  parseEdits,
  promptTellings,
} from "@/lib/narration";
import { classifyTellings } from "@/lib/story";

/**
 * Queries behind the Cutting Room's narration bench (ADR-0007), as plain
 * functions over Drizzle so the integration suite runs them on real D1.
 * The bench is uncut on purpose, like the rest of the Cutting Room.
 */

export type NarrationStatus = "fresh" | "stale" | "never" | "failing" | "requested";

export interface NarrationSummary {
  caseId: string;
  title: string;
  tellings: number;
  status: NarrationStatus;
  generatedAt: string | null;
  edited: boolean;
  rejected: number;
  lastError: string | null;
  followers: number;
}

const isoTime = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function statusOf(
  row:
    | {
        inputHash: string | null;
        attemptedHash: string | null;
        attempts: number;
        requestedAt: Date | null;
        draft: unknown;
      }
    | undefined,
  hash: string,
): NarrationStatus {
  if (row?.requestedAt) return "requested";
  if (row?.inputHash === hash && row.draft) return "fresh";
  if (row?.attemptedHash === hash && row.attempts > 0) return "failing";
  return row?.draft ? "stale" : "never";
}

const hasEdits = (e: NarrationEdits | null) =>
  !!e &&
  (Object.keys(e.spans ?? {}).length > 0 ||
    Object.keys(e.chapters ?? {}).length > 0 ||
    Object.keys(e.recap ?? {}).length > 0);

export async function loadNarrationSummaries(d: Db): Promise<Array<NarrationSummary>> {
  const [inputs, rows, followers, heat] = await Promise.all([
    loadStoryInputs(d),
    d.select().from(storyNarration),
    d
      .select({ caseId: watchlist.caseId, n: sql<number>`count(*)` })
      .from(watchlist)
      .groupBy(watchlist.caseId),
    loadHeatOrder(d),
  ]);
  const byCase = new Map(rows.map((r) => [r.caseId, r]));
  const follows = new Map(followers.map((f) => [f.caseId, f.n]));
  const rank = new Map(heat.map((id, i) => [id, i]));
  const order: Record<NarrationStatus, number> = {
    requested: 0,
    failing: 1,
    never: 2,
    stale: 3,
    fresh: 4,
  };
  return [...inputs.values()]
    .map((input) => {
      const n = narrationInputFor(input);
      const row = byCase.get(input.case.id);
      const rejected = Array.isArray(row?.rejected) ? row.rejected.length : 0;
      return {
        caseId: input.case.id,
        title: input.case.displayTitle,
        tellings: n.tellings.length,
        status: statusOf(row, narrationInputHash(n)),
        generatedAt: isoTime(row?.generatedAt),
        edited: hasEdits(parseEdits(row?.edits)),
        rejected,
        lastError: row?.lastError ?? null,
        followers: follows.get(input.case.id) ?? 0,
      };
    })
    .filter((s) => s.tellings > 0)
    .sort(
      (a, b) =>
        order[a.status] - order[b.status] ||
        b.followers - a.followers ||
        (rank.get(a.caseId) ?? Infinity) - (rank.get(b.caseId) ?? Infinity),
    );
}

export interface EditorTelling {
  mediaId: string;
  sourceName: string;
  title: string;
  overview: string | null;
  releasedAt: string | null;
  episodeLabel: string | null;
  heuristic: SpanClaim;
  ai: SpanClaim | null;
  edit: SpanClaim | null;
  /** Shown to the model (the prompt caps how many tellings it reads). */
  inPrompt: boolean;
}

export interface NarrationEditor {
  caseId: string;
  title: string;
  status: NarrationStatus;
  generatedAt: string | null;
  model: string | null;
  neurons: number | null;
  rejected: Array<string>;
  lastError: string | null;
  attempts: number;
  editedAt: string | null;
  editedBy: string | null;
  tellings: Array<EditorTelling>;
  chapters: Array<{
    phase: Phase;
    numeral: string;
    generic: string;
    ai: ChapterCopy | null;
    edit: Partial<ChapterCopy> | null;
    /** The heuristic's narration: the synopsis clause it would quote. */
    evidence: string | null;
  }>;
  recap: Array<{ phase: Phase; numeral: string; ai: string | null; edit: string | null }>;
  warnings: Array<string>;
}

export async function loadNarrationEditor(d: Db, caseId: string): Promise<NarrationEditor | null> {
  const input = (await loadStoryInputs(d, [caseId])).get(caseId);
  if (!input) return null;
  const row = await narrationRow(d, caseId);
  const [editor] = row?.editedBy
    ? await d.select({ name: user.name }).from(user).where(eq(user.id, row.editedBy))
    : [];
  const draft = parseDraft(row?.draft);
  const edits = parseEdits(row?.edits);
  const n = narrationInputFor(input);
  const inPrompt = new Set(promptTellings(n).map((t) => t.mediaId));
  const confirmed = input.tellings.filter((t) => t.status === "confirmed");
  const heuristic = classifyTellings(confirmed);

  const tellings = [...heuristic]
    .sort(
      (a, b) =>
        (a.releasedAt ?? "9999").localeCompare(b.releasedAt ?? "9999") ||
        (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) ||
        (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0),
    )
    .map((t) => ({
      mediaId: t.mediaId,
      sourceName: t.sourceName,
      title: t.title,
      overview: t.overview,
      releasedAt: t.releasedAt,
      episodeLabel:
        t.serial && t.episodeNumber != null ? `S${t.seasonNumber ?? 1} E${t.episodeNumber}` : null,
      heuristic: { opens: t.opens, reaches: t.reaches, skips: t.skips },
      ai: draft?.spans[t.mediaId] ?? null,
      edit: edits?.spans?.[t.mediaId] ?? null,
      inPrompt: inPrompt.has(t.mediaId),
    }));

  return {
    caseId,
    title: input.case.displayTitle,
    status: statusOf(row ?? undefined, narrationInputHash(n)),
    generatedAt: isoTime(row?.generatedAt),
    model: row?.model ?? null,
    neurons: row?.neurons ?? null,
    rejected: Array.isArray(row?.rejected) ? (row.rejected as Array<string>) : [],
    lastError: row?.lastError ?? null,
    attempts: row?.attempts ?? 0,
    editedAt: isoTime(row?.editedAt),
    editedBy: editor?.name ?? null,
    tellings,
    chapters: PHASES.map((phase) => ({
      phase,
      numeral: numeral(phase),
      generic: PHASE_TITLES[phase],
      ai: draft?.chapters[phase] ?? null,
      edit: edits?.chapters?.[phase] ?? null,
      evidence: heuristic.find((t) => t.evidence[phase])?.evidence[phase] ?? null,
    })),
    recap: PHASES.map((phase) => ({
      phase,
      numeral: numeral(phase),
      ai: draft?.recap[phase] ?? null,
      edit: edits?.recap?.[phase] ?? null,
    })),
    warnings: edits ? editWarnings(edits, n) : [],
  };
}

/** Editors get more room than the model, but not unlimited. */
const EDIT_LIMITS = {
  title: LIMITS.title + 20,
  logline: LIMITS.logline + 100,
  recap: LIMITS.recap + 200,
};

// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/g;

function editText(x: unknown, max: number): string | undefined {
  if (typeof x !== "string") return undefined;
  return x.replace(CONTROL, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Save an editor's overrides. Only this Story's tellings may carry a span;
 * text is trimmed and capped; an empty string is kept (it means "not the AI's
 * words"). Returns the leak warnings for the saved copy — a human's word wins,
 * but they should know.
 */
export async function saveNarrationEdits(
  d: Db,
  userId: string,
  caseId: string,
  raw: NarrationEdits,
  now: Date,
): Promise<{ warnings: Array<string> }> {
  const input = (await loadStoryInputs(d, [caseId])).get(caseId);
  if (!input) throw new Error("No such story");
  const parsed = parseEdits(raw) ?? {};
  const ids = new Set(input.tellings.map((t) => t.mediaId));

  const edits: NarrationEdits = { spans: {}, chapters: {}, recap: {} };
  for (const [id, s] of Object.entries(parsed.spans ?? {})) if (ids.has(id)) edits.spans![id] = s;
  for (const phase of PHASES) {
    const c = parsed.chapters?.[phase];
    const title = editText(c?.title, EDIT_LIMITS.title);
    const logline = editText(c?.logline, EDIT_LIMITS.logline);
    if (title !== undefined || logline !== undefined) {
      edits.chapters![phase] = {
        ...(title !== undefined ? { title } : {}),
        ...(logline !== undefined ? { logline } : {}),
      };
    }
    const recap = editText(parsed.recap?.[phase], EDIT_LIMITS.recap);
    if (recap !== undefined) edits.recap![phase] = recap;
  }

  const stored = hasEdits(edits) ? edits : null;
  await d
    .insert(storyNarration)
    .values({ caseId, edits: stored, editedBy: userId, editedAt: now })
    .onConflictDoUpdate({
      target: storyNarration.caseId,
      set: { edits: stored, editedBy: userId, editedAt: now },
    });
  return { warnings: stored ? editWarnings(stored, narrationInputFor(input)) : [] };
}
