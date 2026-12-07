import { createServerFn } from "@tanstack/react-start";
import { requireUser } from "./auth";
import { resolveCaseId } from "./coverage-points";
import { narrateStories, requestRegeneration } from "./ingest/narrate";
import { loadNarrationEditor, loadNarrationSummaries, saveNarrationEdits } from "./narration-data";
import type { NarrationEdits } from "@/lib/narration";
import { db } from "@/db";

/**
 * The Cutting Room's narration bench (ADR-0007). Editors see the AI draft
 * uncut beside the heuristic, and override any field. Every handler calls
 * `requireUser()` itself: server functions are public endpoints.
 */

export const listNarrations = createServerFn({ method: "GET" }).handler(async () => {
  await requireUser();
  return await loadNarrationSummaries(db());
});

export const getNarrationEditor = createServerFn({ method: "GET" })
  .validator((caseId: unknown) => {
    if (typeof caseId !== "string" || caseId.length === 0) throw new Error("caseId required");
    return caseId;
  })
  .handler(async ({ data: caseId }) => {
    await requireUser();
    const d = db();
    const live = await resolveCaseId(d, caseId);
    if (live === null) return { kind: "missing" as const };
    if (live !== caseId) return { kind: "moved" as const, caseId: live };
    const editor = await loadNarrationEditor(d, live);
    return editor ? { kind: "found" as const, editor } : { kind: "missing" as const };
  });

export const saveNarration = createServerFn({ method: "POST" })
  .validator((input: { caseId: string; edits: NarrationEdits }) => {
    if (typeof input.caseId !== "string" || input.caseId.length === 0)
      throw new Error("caseId required");
    if (typeof input.edits !== "object" || input.edits === null) throw new Error("edits required");
    return input;
  })
  .handler(async ({ data }) => {
    const user = await requireUser();
    return await saveNarrationEdits(db(), user.id, data.caseId, data.edits, new Date());
  });

/**
 * Ask for a fresh draft. The Story goes to the front of the cron's queue and,
 * budget allowing, is narrated right away. The model is only ever called
 * here and from the cron — never by a reader — and always inside the day's
 * neuron share; edits are untouched either way.
 */
export const regenerateNarration = createServerFn({ method: "POST" })
  .validator((caseId: unknown) => {
    if (typeof caseId !== "string" || caseId.length === 0) throw new Error("caseId required");
    return caseId;
  })
  .handler(async ({ data: caseId }) => {
    await requireUser();
    const d = db();
    const now = new Date();
    const live = await resolveCaseId(d, caseId);
    if (live === null) throw new Error("No such story");
    await requestRegeneration(d, live, now);
    const report = await narrateStories({ d, now, caseId: live, maxCalls: 1 });
    return {
      outcome: report.generated
        ? ("generated" as const)
        : report.budgetExhausted
          ? ("queued" as const)
          : ("failed" as const),
    };
  });
