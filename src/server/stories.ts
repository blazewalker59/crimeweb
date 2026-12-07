import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { requireUser, sessionUserOrNull } from "./auth";
import { loadCoveragePoints, loadDossier, resolveCaseId } from "./coverage-points";
import {
  follow,
  loadHeatOrder,
  loadNarrations,
  loadReaderContext,
  loadShieldDefault,
  loadStoryInputs,
  markSeen,
  mediaExists,
  readerFor,
  setShieldDefault,
  setStoryShield,
  setWatched,
  unfollow,
} from "./story-data";
import { loadStoryAlerts } from "./alerts-data";
import { alertConfig } from "./ingest/alerts";
import type { Wave } from "@/lib/convergence";
import type { Shelf } from "@/lib/shelf";
import type { StoryView, TellingRow } from "@/lib/story";
import type { DossierCoverage } from "./coverage-points";
import type { StoryAlerts } from "./alerts-data";
import { db } from "@/db";
import { convergencesSince, groupByCase, waves } from "@/lib/convergence";
import { composeShelf } from "@/lib/shelf";
import { buildStory } from "@/lib/story";
import { toPlainText } from "@/lib/spoiler-shield";

/**
 * Stories, Following and the spoiler shield (ADR-0006).
 *
 * Every handler calls `requireUser()` itself — server functions are public
 * HTTP endpoints, and reader state is private per user (ADR-0002). The
 * shield is applied here, on the server, so sealed text never reaches the
 * client.
 */

const toTelling = (c: DossierCoverage): TellingRow => ({
  mediaId: c.mediaId,
  sourceName: c.sourceName,
  title: c.title,
  overview: c.overview,
  stillPath: c.stillPath,
  kind: c.kind,
  releasedAt: c.releasedAt,
  status: c.status,
  seasonNumber: c.seasonNumber,
  episodeNumber: c.episodeNumber,
  caseScope: c.caseScope,
});

export interface StoryPage {
  story: StoryView;
  /** The case file: every non-rejected Coverage link for the strip. */
  caseFile: {
    points: Array<{
      id: string;
      sourceName: string;
      title: string;
      releasedAt: string;
      unconfirmed: boolean;
    }>;
    waves: Array<Wave>;
  };
  /** The saved per-story setting (null inherits), followed or not, and the user's own. */
  storyShield: boolean | null;
  shieldDefault: boolean;
  /** True when this visit's shield came from `?shield=` rather than a setting. */
  visitOverride: boolean;
  /** "Tell me when" for this Story; null unless followed. */
  alerts: StoryAlerts | null;
}

export type StoryResult =
  { kind: "moved"; caseId: string } | { kind: "missing" } | { kind: "found"; page: StoryPage };

type ShieldParam = "on" | "off" | undefined;

export const getStory = createServerFn({ method: "GET" })
  .validator((input: { caseId: string; shield?: ShieldParam }) => ({
    caseId: String(input.caseId),
    shield: input.shield === "on" || input.shield === "off" ? input.shield : undefined,
  }))
  .handler(async ({ data }): Promise<StoryResult> => {
    const user = await requireUser();
    const d = db();
    const live = await resolveCaseId(d, data.caseId);
    if (live === null) return { kind: "missing" };
    // A merged-away Story forwards to its survivor, so shared links survive.
    if (live !== data.caseId) return { kind: "moved", caseId: live };

    const [dossier, points, ctx, narrations] = await Promise.all([
      loadDossier(d, live),
      loadCoveragePoints(d, live),
      loadReaderContext(d, user.id),
      loadNarrations(d, [live]),
    ]);
    if (!dossier) return { kind: "missing" };

    const override = data.shield === undefined ? undefined : data.shield === "on";
    const alerts = ctx.follows.has(live)
      ? await loadStoryAlerts(d, user.id, live, alertConfig(env))
      : null;
    const storyWaves = waves(points);
    const story = buildStory({
      case: dossier.case,
      people: dossier.people,
      tellings: dossier.coverage.map(toTelling),
      waves: storyWaves,
      reader: readerFor(ctx, live, override),
      narration: narrations.get(live) ?? null,
    });

    // The case file is the uncut record, but it still sits under the shield:
    // mark titles come from the shielded view, never the raw row.
    const shownTitle = new Map(
      [...story.order, ...story.unconfirmed].map((t) => [t.mediaId, toPlainText(t.title)]),
    );

    return {
      kind: "found",
      page: {
        story,
        caseFile: {
          points: dossier.coverage.flatMap((cv) =>
            cv.releasedAt
              ? [
                  {
                    id: cv.mediaId,
                    sourceName: cv.sourceName,
                    title: shownTitle.get(cv.mediaId) ?? "",
                    releasedAt: cv.releasedAt,
                    unconfirmed: cv.status === "proposed",
                  },
                ]
              : [],
          ),
          waves: storyWaves,
        },
        storyShield: ctx.storyShields.get(live) ?? null,
        shieldDefault: ctx.shieldDefault,
        visitOverride: override !== undefined,
        alerts,
      },
    };
  });

/** The Now Following shelf: every Story, shielded for this reader. */
export const getNowFollowing = createServerFn({ method: "GET" }).handler(
  async (): Promise<Shelf & { shieldDefault: boolean; followingCount: number }> => {
    const user = await requireUser();
    const d = db();
    const [inputs, points, ctx] = await Promise.all([
      loadStoryInputs(d),
      loadCoveragePoints(d),
      loadReaderContext(d, user.id),
    ]);
    const byCase = groupByCase(points);
    const stories = [...inputs.values()].map((input) =>
      buildStory({
        ...input,
        waves: waves(byCase.get(input.case.id) ?? []),
        reader: readerFor(ctx, input.case.id),
      }),
    );
    const shelf = composeShelf(stories, convergencesSince(points, null));
    return { ...shelf, shieldDefault: ctx.shieldDefault, followingCount: ctx.follows.size };
  },
);

/** Every Story with a telling, for /stories: followed first, then by Heat. */
export const listStories = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser();
  const d = db();
  const [inputs, points, ctx, heat] = await Promise.all([
    loadStoryInputs(d),
    loadCoveragePoints(d),
    loadReaderContext(d, user.id),
    loadHeatOrder(d),
  ]);
  const rank = new Map(heat.map((id, i) => [id, i]));
  const byCase = groupByCase(points);
  return [...inputs.values()]
    .map((input) =>
      buildStory({
        ...input,
        waves: waves(byCase.get(input.case.id) ?? []),
        reader: readerFor(ctx, input.case.id),
      }),
    )
    .filter((s) => s.order.length > 0 || s.unconfirmed.length > 0)
    .sort(
      (a, b) =>
        Number(b.following) - Number(a.following) ||
        (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
    );
});

const caseIdInput = (caseId: unknown) => {
  if (typeof caseId !== "string" || caseId.length === 0) throw new Error("caseId required");
  return caseId;
};

export const followStory = createServerFn({ method: "POST" })
  .validator(caseIdInput)
  .handler(async ({ data: caseId }) => {
    const user = await requireUser();
    const d = db();
    const live = await resolveCaseId(d, caseId);
    if (live === null) throw new Error("No such story");
    await follow(d, user.id, live);
    return { ok: true };
  });

export const unfollowStory = createServerFn({ method: "POST" })
  .validator(caseIdInput)
  .handler(async ({ data: caseId }) => {
    const user = await requireUser();
    await unfollow(db(), user.id, caseId);
    return { ok: true };
  });

/** Called once a Story page has rendered: clears its "new chapter" marks. */
export const markStorySeen = createServerFn({ method: "POST" })
  .validator(caseIdInput)
  .handler(async ({ data: caseId }) => {
    const user = await requireUser();
    await markSeen(db(), user.id, caseId);
    return { ok: true };
  });

export const setTellingWatched = createServerFn({ method: "POST" })
  .validator((input: { mediaId: string; watched: boolean }) => {
    if (typeof input.mediaId !== "string" || input.mediaId.length === 0)
      throw new Error("mediaId required");
    return { mediaId: input.mediaId, watched: input.watched === true };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();
    const d = db();
    if (!(await mediaExists(d, data.mediaId))) throw new Error("No such telling");
    await setWatched(d, user.id, data.mediaId, data.watched);
    return { ok: true };
  });

/** Save the shield for one Story, followed or not; null goes back to the default. */
export const setStoryShieldFn = createServerFn({ method: "POST" })
  .validator((input: { caseId: string; shield: boolean | null }) => ({
    caseId: caseIdInput(input.caseId),
    shield: input.shield === null ? null : input.shield === true,
  }))
  .handler(async ({ data }) => {
    const user = await requireUser();
    const d = db();
    const live = await resolveCaseId(d, data.caseId);
    if (live === null) throw new Error("No such story");
    await setStoryShield(d, user.id, live, data.shield);
    return { saved: true };
  });

export const setShieldDefaultFn = createServerFn({ method: "POST" })
  .validator((shield: unknown) => shield === true)
  .handler(async ({ data: shield }) => {
    const user = await requireUser();
    await setShieldDefault(db(), user.id, shield);
    return { ok: true };
  });

/**
 * Who is reading, for the header: their name and shield setting, or null when
 * signed out. Never throws, so it can run on every page including /signin.
 */
export const getViewer = createServerFn({ method: "GET" }).handler(async () => {
  const user = await sessionUserOrNull();
  if (!user) return null;
  const shieldDefault = await loadShieldDefault(db(), user.id);
  return { name: user.name, email: user.email, shieldDefault };
});
