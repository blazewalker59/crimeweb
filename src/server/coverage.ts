import { createServerFn } from "@tanstack/react-start";
import { requireUser } from "./auth";
import {
  loadCasePage,
  loadFeedSources,
  loadLatest,
  resolveCaseId,
  searchCoverage,
} from "./coverage-data";
import { db } from "@/db";

/**
 * Server functions for the three reader surfaces. Each is a public HTTP
 * endpoint, so each checks the session itself (AGENTS.md).
 */

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const getLatest = createServerFn({ method: "GET" })
  .validator((input: { source?: string; until?: string }) => ({
    source: typeof input.source === "string" && input.source ? input.source : undefined,
    until: isDay(input.until) ? input.until : undefined,
  }))
  .handler(async ({ data }) => {
    await requireUser();
    const d = db();
    const [page, sources] = await Promise.all([
      loadLatest(d, { now: new Date(), sourceId: data.source, until: data.until }),
      loadFeedSources(d),
    ]);
    return { ...page, sources };
  });

/** A case, following merges: `redirectTo` is set when the id was merged away. */
export const getCase = createServerFn({ method: "GET" })
  .validator((caseId: string) => String(caseId))
  .handler(async ({ data: caseId }) => {
    await requireUser();
    const d = db();
    const live = await resolveCaseId(d, caseId);
    if (!live) return { page: null, redirectTo: null };
    if (live !== caseId) return { page: null, redirectTo: live };
    return { page: await loadCasePage(d, live), redirectTo: null };
  });

export const search = createServerFn({ method: "GET" })
  .validator((q: string) => String(q).slice(0, 200))
  .handler(async ({ data }) => {
    await requireUser();
    return await searchCoverage(db(), data);
  });
