import { createServerFn } from "@tanstack/react-start";
import { desc, eq, isNull } from "drizzle-orm";
import { requireUser } from "./auth";
import { loadReaderContext, loadStoryInputs, readerFor } from "./story-data";
import type { Redacted } from "@/lib/spoiler-shield";
import { db } from "@/db";
import { cases, coverage, mediaItems, sources } from "@/db/schema";
import { plain } from "@/lib/spoiler-shield";
import { buildStory } from "@/lib/story";

/**
 * The coverage timeline — every release, newest first (issue #14).
 *
 * Chronological rather than Heat-ranked. That is a presentation choice, not a
 * reversal of the ranking decision in #11: Heat still exists and still ranks
 * Cases on /cases. What the timeline adds is the TEMPORAL relationship between
 * coverage, which is what "seeing what the sources are covering lately"
 * actually means — a ranked grid puts cases in order, a timeline shows sources
 * converging.
 *
 * Presented as The Reel (ADR-0006). Titles go through the reader's spoiler
 * shield like everywhere else — "Karen Read: The Verdict" is a spoiler on a
 * feed as much as on a Story page.
 */

export interface TimelineSibling {
  id: string;
  sourceName: string;
  title: Redacted;
  releasedAt: string | null;
  gapDays: number | null;
}

export interface TimelineEvent {
  id: string;
  mediaId: string;
  sourceName: string;
  title: Redacted;
  /** Sealed by the shield: the still is withheld along with the words. */
  sealed: boolean;
  /** TMDb still path, or null. Only ~68% of items have one, and The First 48
   *  has none at all — the UI must degrade, not leave holes. */
  stillPath: string | null;
  releasedAt: string | null;
  caseId: string;
  caseTitle: string;
  isProvisional: boolean;
  proposed: boolean;
  siblings: Array<TimelineSibling>;
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const listTimeline = createServerFn({ method: "GET" })
  .validator((sourceId: string | undefined) => sourceId)
  .handler(async ({ data: sourceId }): Promise<Array<TimelineEvent>> => {
    const user = await requireUser();
    const d = db();
    const rows = await d
      .select({
        coverageId: coverage.id,
        status: coverage.status,
        mediaId: mediaItems.id,
        title: mediaItems.title,
        stillPath: mediaItems.stillPath,
        releasedAt: mediaItems.releasedAt,
        sourceName: sources.name,
        sourceId: mediaItems.sourceId,
        caseId: cases.id,
        caseTitle: cases.displayTitle,
        isProvisional: cases.isProvisional,
      })
      .from(coverage)
      .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
      .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
      .innerJoin(cases, eq(cases.id, coverage.caseId))
      // Merged-away cases never surface; reads follow the chain.
      //
      // Note the source filter is deliberately NOT applied here. Filtering the
      // query would also drop the sibling coverage that the "Also on X"
      // disclosure is built from — a case covered by Dateline and 20/20 would
      // stop showing the crossover the moment you filtered to one of them,
      // which is exactly the thing the feed exists to surface. The filter is
      // applied to the returned EVENTS instead, after siblings are computed.
      .where(isNull(cases.mergedInto))
      .orderBy(desc(mediaItems.releasedAt))
      .limit(150);

    // The shield needs each Story whole — a reader's place depends on every
    // telling they've watched, not just the ones in this page of the feed.
    const caseIds = [...new Set(rows.map((r) => r.caseId))];
    const [inputs, ctx] = await Promise.all([
      loadStoryInputs(d, caseIds),
      loadReaderContext(d, user.id),
    ]);
    const shown = new Map<string, { title: Redacted; sealed: boolean }>();
    for (const [caseId, input] of inputs) {
      const story = buildStory({ ...input, waves: [], reader: readerFor(ctx, caseId) });
      for (const t of [...story.order, ...story.unconfirmed]) {
        shown.set(`${caseId}:${t.mediaId}`, { title: t.title, sealed: t.sealed });
      }
    }
    const titleOf = (caseId: string, mediaId: string, raw: string) =>
      shown.get(`${caseId}:${mediaId}`) ?? { title: plain(raw), sealed: false };

    // Group by case so each event can name where else it was covered.
    const byCase = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byCase.get(r.caseId) ?? [];
      list.push(r);
      byCase.set(r.caseId, list);
    }

    return rows
      .filter((r) => !sourceId || r.sourceId === sourceId)
      .map((r) => {
        const family = byCase.get(r.caseId) ?? [];
        const siblings = family
          .filter((s) => s.mediaId !== r.mediaId && s.sourceName !== r.sourceName)
          .map((s) => ({
            id: s.mediaId,
            sourceName: s.sourceName,
            title: titleOf(s.caseId, s.mediaId, s.title).title,
            releasedAt: iso(s.releasedAt),
            gapDays:
              s.releasedAt && r.releasedAt
                ? Math.round(Math.abs(s.releasedAt.getTime() - r.releasedAt.getTime()) / 86400000)
                : null,
          }))
          .sort((a, b) => ((a.releasedAt ?? "") < (b.releasedAt ?? "") ? 1 : -1));

        const shownTitle = titleOf(r.caseId, r.mediaId, r.title);
        return {
          id: r.coverageId,
          mediaId: r.mediaId,
          sourceName: r.sourceName,
          title: shownTitle.title,
          sealed: shownTitle.sealed,
          stillPath: shownTitle.sealed ? null : r.stillPath,
          releasedAt: iso(r.releasedAt),
          caseId: r.caseId,
          caseTitle: r.caseTitle,
          isProvisional: r.isProvisional,
          proposed: r.status === "proposed",
          siblings,
        };
      });
  });
