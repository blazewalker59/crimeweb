import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "./coverage-points";
import type { ReaderState, StoryCase, TellingRow } from "@/lib/story";
import type { Person } from "@/lib/spoiler-shield";
import type { EffectiveNarration } from "@/lib/narration";
import { effectiveNarration, parseDraft, parseEdits } from "@/lib/narration";
import {
  casePeople,
  cases,
  coverage,
  mediaItems,
  sources,
  storyNarration,
  userMediaState,
  userSettings,
  userStorySettings,
  watchlist,
} from "@/db/schema";

/**
 * The queries behind Stories, Following and the spoiler shield (ADR-0006).
 *
 * Plain functions over a Drizzle instance, like coverage-points.ts, so the
 * integration suite runs them against real D1. Every function that touches
 * reader state takes the user id explicitly: the server functions in
 * stories.ts get it from `requireUser()`, never from the client.
 */

const iso = (d: Date) => d.toISOString().slice(0, 10);
const nowDate = () => new Date();

export interface StoryInput {
  case: StoryCase;
  people: Array<Person>;
  tellings: Array<TellingRow>;
  /** Cached narration (ADR-0007); null until the cron writes one. */
  narration: EffectiveNarration | null;
}

/**
 * Cached narration for these Stories: the validated draft with any human
 * edits laid over it. Read-only — readers never trigger generation.
 */
export async function loadNarrations(
  d: Db,
  caseIds?: Array<string>,
): Promise<Map<string, EffectiveNarration>> {
  if (caseIds && caseIds.length === 0) return new Map();
  const rows = await d
    .select({
      caseId: storyNarration.caseId,
      draft: storyNarration.draft,
      edits: storyNarration.edits,
    })
    .from(storyNarration)
    .where(caseIds ? inArray(storyNarration.caseId, caseIds) : undefined);
  const out = new Map<string, EffectiveNarration>();
  for (const r of rows) {
    const n = effectiveNarration(parseDraft(r.draft), parseEdits(r.edits));
    if (n) out.set(r.caseId, n);
  }
  return out;
}

/**
 * Live Stories with their people and every non-rejected Telling, keyed by
 * case id. Omitting `caseIds` loads them all — the shelf classifies every
 * Story to find the ones still waiting for an ending. ~30 Stories today;
 * revisit with the briefing's full-history load (ADR-0004) around 10k rows.
 */
export async function loadStoryInputs(
  d: Db,
  caseIds?: Array<string>,
): Promise<Map<string, StoryInput>> {
  if (caseIds && caseIds.length === 0) return new Map();
  const caseRows = await d
    .select({
      id: cases.id,
      displayTitle: cases.displayTitle,
      summary: cases.summary,
      location: cases.location,
      occurredYear: cases.occurredYear,
      isProvisional: cases.isProvisional,
    })
    .from(cases)
    .where(and(isNull(cases.mergedInto), caseIds ? inArray(cases.id, caseIds) : undefined));
  const ids = caseRows.map((c) => c.id);
  if (ids.length === 0) return new Map();

  const people = await d
    .select({ caseId: casePeople.caseId, name: casePeople.name, role: casePeople.role })
    .from(casePeople)
    .where(inArray(casePeople.caseId, ids));

  const rows = await d
    .select({
      caseId: coverage.caseId,
      mediaId: mediaItems.id,
      sourceName: sources.name,
      title: mediaItems.title,
      overview: mediaItems.overview,
      stillPath: mediaItems.stillPath,
      kind: mediaItems.kind,
      releasedAt: mediaItems.releasedAt,
      seasonNumber: mediaItems.seasonNumber,
      episodeNumber: mediaItems.episodeNumber,
      caseScope: sources.caseScope,
      status: coverage.status,
    })
    .from(coverage)
    .innerJoin(mediaItems, eq(mediaItems.id, coverage.mediaItemId))
    .innerJoin(sources, eq(sources.id, mediaItems.sourceId))
    .where(
      and(
        inArray(coverage.caseId, ids),
        ne(coverage.status, "rejected"),
        isNull(mediaItems.duplicateOf),
      ),
    );

  const narrations = await loadNarrations(d, caseIds ? ids : undefined);
  const out = new Map<string, StoryInput>(
    caseRows.map((c) => [
      c.id,
      { case: c, people: [], tellings: [], narration: narrations.get(c.id) ?? null },
    ]),
  );
  for (const p of people) out.get(p.caseId)?.people.push({ name: p.name, role: p.role });
  for (const r of rows) {
    if (!r.caseId) continue;
    out.get(r.caseId)?.tellings.push({
      mediaId: r.mediaId,
      sourceName: r.sourceName,
      title: r.title,
      overview: r.overview,
      stillPath: r.stillPath,
      kind: r.kind,
      releasedAt: r.releasedAt ? iso(r.releasedAt) : null,
      status: r.status === "confirmed" ? "confirmed" : "proposed",
      seasonNumber: r.seasonNumber,
      episodeNumber: r.episodeNumber,
      caseScope: r.caseScope,
    });
  }
  return out;
}

export interface FollowRow {
  caseId: string;
  addedAt: Date;
  lastSeenAt: Date | null;
  spoilerShield: boolean | null;
}

export interface ReaderContext {
  watched: Set<string>;
  follows: Map<string, FollowRow>;
  /** Per-story shield settings, followed or not (user_story_settings). */
  storyShields: Map<string, boolean>;
  /** The user's own shield setting; true when they never changed it. */
  shieldDefault: boolean;
}

/** Everything private to one reader, in four small queries. */
export async function loadReaderContext(d: Db, userId: string): Promise<ReaderContext> {
  const [watchedRows, followRows, settings, storyRows] = await Promise.all([
    d
      .select({ mediaId: userMediaState.mediaItemId })
      .from(userMediaState)
      .where(eq(userMediaState.userId, userId)),
    d
      .select({
        caseId: watchlist.caseId,
        addedAt: watchlist.addedAt,
        lastSeenAt: watchlist.lastSeenAt,
        spoilerShield: watchlist.spoilerShield,
      })
      .from(watchlist)
      .where(eq(watchlist.userId, userId)),
    d
      .select({ spoilerShield: userSettings.spoilerShield })
      .from(userSettings)
      .where(eq(userSettings.userId, userId)),
    d
      .select({ caseId: userStorySettings.caseId, spoilerShield: userStorySettings.spoilerShield })
      .from(userStorySettings)
      .where(eq(userStorySettings.userId, userId)),
  ]);
  const storyShields = new Map<string, boolean>();
  // Before 0005 the setting lived on the follow; a value written there by
  // the previous Worker during a deploy still counts until it is replaced.
  for (const f of followRows)
    if (f.spoilerShield !== null) storyShields.set(f.caseId, f.spoilerShield);
  for (const r of storyRows) {
    if (r.spoilerShield === null) storyShields.delete(r.caseId);
    else storyShields.set(r.caseId, r.spoilerShield);
  }
  return {
    watched: new Set(watchedRows.map((r) => r.mediaId)),
    follows: new Map(followRows.map((r) => [r.caseId, r])),
    storyShields,
    shieldDefault: settings[0]?.spoilerShield ?? true,
  };
}

/**
 * One reader's state for one Story.
 *
 * The shield is, in order: a one-off override for this visit (`?shield=` in a
 * shared link), the reader's saved setting for this Story — followed or not —
 * then the user's own setting.
 */
export function readerFor(
  ctx: ReaderContext,
  caseId: string,
  visitOverride?: boolean,
): ReaderState {
  const followRow = ctx.follows.get(caseId);
  return {
    watched: ctx.watched,
    following: followRow
      ? {
          since: iso(followRow.addedAt),
          lastSeenAt: followRow.lastSeenAt ? iso(followRow.lastSeenAt) : null,
        }
      : null,
    shield: visitOverride ?? ctx.storyShields.get(caseId) ?? ctx.shieldDefault,
  };
}

export async function follow(d: Db, userId: string, caseId: string): Promise<void> {
  const now = nowDate();
  await d
    .insert(watchlist)
    .values({ userId, caseId, addedAt: now, lastSeenAt: now })
    .onConflictDoNothing();
}

export async function unfollow(d: Db, userId: string, caseId: string): Promise<void> {
  await d.delete(watchlist).where(and(eq(watchlist.userId, userId), eq(watchlist.caseId, caseId)));
}

/** Record that the follower has looked at the Story; no-op if not following. */
export async function markSeen(d: Db, userId: string, caseId: string): Promise<void> {
  await d
    .update(watchlist)
    .set({ lastSeenAt: nowDate() })
    .where(and(eq(watchlist.userId, userId), eq(watchlist.caseId, caseId)));
}

export async function setWatched(
  d: Db,
  userId: string,
  mediaId: string,
  watched: boolean,
): Promise<void> {
  if (watched) {
    await d
      .insert(userMediaState)
      .values({ userId, mediaItemId: mediaId, viewedAt: nowDate() })
      .onConflictDoNothing();
  } else {
    await d
      .delete(userMediaState)
      .where(and(eq(userMediaState.userId, userId), eq(userMediaState.mediaItemId, mediaId)));
  }
}

/**
 * Save a per-story shield setting, whether or not the reader follows the
 * Story; null goes back to the user's own setting. It outlives an unfollow.
 */
export async function setStoryShield(
  d: Db,
  userId: string,
  caseId: string,
  shield: boolean | null,
): Promise<void> {
  const now = nowDate();
  await d
    .insert(userStorySettings)
    .values({ userId, caseId, spoilerShield: shield, updatedAt: now })
    .onConflictDoUpdate({
      target: [userStorySettings.userId, userStorySettings.caseId],
      set: { spoilerShield: shield, updatedAt: now },
    });
  // Clear the pre-0005 copy too, so "use my setting" really does.
  if (shield === null)
    await d
      .update(watchlist)
      .set({ spoilerShield: null })
      .where(and(eq(watchlist.userId, userId), eq(watchlist.caseId, caseId)));
}

export async function setShieldDefault(d: Db, userId: string, shield: boolean): Promise<void> {
  const now = nowDate();
  await d
    .insert(userSettings)
    .values({ userId, spoilerShield: shield, updatedAt: now })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { spoilerShield: shield, updatedAt: now },
    });
}

/** The user's own shield setting; true when they never changed it. */
export async function loadShieldDefault(d: Db, userId: string): Promise<boolean> {
  const [row] = await d
    .select({ spoilerShield: userSettings.spoilerShield })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  return row?.spoilerShield ?? true;
}

/**
 * Live case ids ordered by Heat, hottest first.
 *
 * Heat is computed at READ time from its two stored inputs, so it never goes
 * stale between cron runs — see docs/v2-schema.md and issue #11. 7776000 is
 * the 90-day decay window in seconds. (Formerly listCasesByHeat; the Stories
 * index now uses it for ordering.)
 */
export async function loadHeatOrder(d: Db): Promise<Array<string>> {
  const rows = await d
    .select({
      id: cases.id,
      heat: sql<number>`
        (1.0 + 2.0 * ${cases.sourceCount90d})
        * exp(-(unixepoch() - coalesce(${cases.lastCoverageAt}, 0)) / 7776000.0)
      `.as("heat"),
    })
    .from(cases)
    .where(isNull(cases.mergedInto))
    .orderBy(desc(sql`heat`), cases.id);
  return rows.map((r) => r.id);
}

/** Whether a media item exists, so a bad id is a clear error, not an FK one. */
export async function mediaExists(d: Db, mediaId: string): Promise<boolean> {
  const [row] = await d
    .select({ id: mediaItems.id })
    .from(mediaItems)
    .where(eq(mediaItems.id, mediaId));
  return row !== undefined;
}
