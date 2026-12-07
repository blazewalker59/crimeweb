import { describe, expect, it } from "vitest";
import discover from "../../fixtures/tmdb/discover.json";
import shows from "../../fixtures/tmdb/shows.json";
import verified from "../../../../docs/research/curated-catalogue.verified.json";
import type { DiscoverResult, ShowDetails } from "@/server/ingest/classify";
import { CURATED_SHOWS } from "@/server/ingest/catalogue";
import {
  groupKey,
  groupPrompt,
  inferCaseScope,
  inferKind,
  isDue,
  isGenericTitle,
  screenDiscoverResult,
  screenShowDetails,
  seasonsToWalk,
  windowCutoff,
} from "@/server/ingest/classify";

const TODAY = "2026-12-06";
const tv = (id: number) => discover.tv.find((r) => r.id === id) as DiscoverResult;
const movie = (id: number) => discover.movie.find((r) => r.id === id) as DiscoverResult;
const show = (id: number) => (shows as Record<string, ShowDetails>)[String(id)]!;

describe("screenDiscoverResult — what discovery lets in", () => {
  it.each([
    [64439, "Making a Murderer"],
    [26101, "The Keepers"],
    [206816, "Death in the Dorms"],
    [87600, "The Disappearance of Madeleine McCann"],
  ])("accepts documentary true crime: tv/%i %s", (id) => {
    expect(screenDiscoverResult(tv(id), "tv", TODAY)).toEqual({ accept: true });
  });

  // Scripted dramatisations carry the true-crime keyword and the Crime genre;
  // these three would otherwise mint Cases from a TV drama.
  it.each([
    [225634, "Monsters: The Lyle and Erik Menendez Story"],
    [122196, "The Staircase (2022 HBO drama)"],
    [113988, "DAHMER - Monster"],
    [126, "Unsolved Mysteries (1988; no Documentary genre)"],
  ])("rejects tv/%i %s as not a documentary", (id) => {
    expect(screenDiscoverResult(tv(id), "tv", TODAY)).toEqual({
      accept: false,
      reason: "not a documentary",
    });
  });

  it("rejects Mayday by denylist: Documentary + Crime + investigative overview, but air disasters", () => {
    expect(screenDiscoverResult(tv(90), "tv", TODAY)).toEqual({
      accept: false,
      reason: "denylisted",
    });
    // And the text screen would have caught it even without the denylist.
    const { id: _id, ...rest } = tv(90);
    expect(screenDiscoverResult({ ...rest, id: 1 }, "tv", TODAY)).toMatchObject({
      reason: "off-topic subject",
    });
  });

  it("rejects paranormal-mixed series (Unsolved Mysteries 2020) — the curated floor covers it", () => {
    expect(screenDiscoverResult(tv(105177), "tv", TODAY)).toMatchObject({
      reason: "off-topic subject",
    });
    expect(CURATED_SHOWS.some((s) => s.tmdbId === 105177)).toBe(true);
  });

  it("rejects non-English, unreleased and overview-less results", () => {
    expect(screenDiscoverResult(tv(95637), "tv", TODAY)).toMatchObject({
      reason: "not English-language",
    });
    expect(screenDiscoverResult(tv(999001), "tv", TODAY)).toMatchObject({ reason: "unreleased" });
    expect(screenDiscoverResult(tv(999002), "tv", TODAY)).toMatchObject({ reason: "no overview" });
  });

  it("rejects adult and disqualifying genres", () => {
    expect(screenDiscoverResult({ ...tv(64439), adult: true }, "tv", TODAY)).toMatchObject({
      reason: "adult",
    });
    expect(
      screenDiscoverResult({ ...tv(64439), genre_ids: [99, 80, 16] }, "tv", TODAY),
    ).toMatchObject({ reason: "disqualifying genre" });
  });

  it("films: documentary in, TV-movie dramatisations out", () => {
    expect(screenDiscoverResult(movie(1360610), "movie", TODAY).accept).toBe(true);
    expect(screenDiscoverResult(movie(923632), "movie", TODAY).accept).toBe(true);
    expect(screenDiscoverResult(movie(1012661), "movie", TODAY)).toMatchObject({
      reason: "not a documentary",
    });
    expect(screenDiscoverResult(movie(458294), "movie", TODAY)).toMatchObject({
      reason: "not a documentary",
    });
  });

  it("a documentary with no crime vocabulary is held back (and curated instead)", () => {
    expect(screenDiscoverResult(movie(1517772), "movie", TODAY)).toMatchObject({
      reason: "no crime vocabulary",
    });
  });
});

describe("screenShowDetails — the second pass on full details", () => {
  it("accepts verified docuseries and rejects the 2022 Staircase drama", () => {
    expect(screenShowDetails(show(26101)).accept).toBe(true);
    expect(screenShowDetails(show(122196))).toMatchObject({ reason: "not a documentary" });
  });

  it("rejects a show with no episodes", () => {
    expect(screenShowDetails({ ...show(26101), number_of_episodes: 0 })).toMatchObject({
      reason: "no episodes",
    });
  });
});

describe("inferCaseScope — scope for DISCOVERED shows", () => {
  it("reads a one-season Miniseries as a single-case docuseries", () => {
    expect(inferCaseScope(show(26101))).toBe("series");
  });

  it("reads a short one-season Documentary as a single-case docuseries", () => {
    expect(inferCaseScope(show(87600))).toBe("series");
  });

  it("keeps anthologies per episode even when TMDb types them Miniseries", () => {
    expect(inferCaseScope(show(206816))).toBe("episode");
    // One season of Death in the Dorms alone is still an anthology.
    const oneSeason = { ...show(206816), seasons: show(206816).seasons!.slice(0, 1) };
    expect(inferCaseScope(oneSeason)).toBe("episode");
  });

  it("keeps multi-season shows per episode", () => {
    expect(inferCaseScope(show(64439))).toBe("episode");
    expect(inferCaseScope(show(11105))).toBe("episode");
  });

  /**
   * Regression benchmark over the verified catalogue: how often the
   * conservative heuristic agrees with the hand-curated scope. Disagreements
   * must only ever be "curated says series/season, heuristic says episode" —
   * the safe direction — and are exactly why curation exists.
   */
  it("never folds a curated anthology into one Case", () => {
    const disagreements: Array<string> = [];
    for (const entry of verified.tv) {
      const curated = CURATED_SHOWS.find((s) => s.tmdbId === entry.tmdbId);
      if (!curated) continue;
      const inferred = inferCaseScope({
        id: entry.tmdbId,
        name: entry.title,
        overview: entry.overviewExcerpt,
        type: entry.type,
        number_of_episodes: entry.seasons.reduce((n, s) => n + s.episodes, 0),
        seasons: entry.seasons.map((s) => ({ season_number: s.season, episode_count: s.episodes })),
      });
      if (inferred !== curated.caseScope) {
        expect(curated.caseScope).not.toBe("episode");
        disagreements.push(`${entry.title}: ${curated.caseScope}→${inferred}`);
      }
    }
    // The multi-part docuseries (Making a Murderer, The Jinx, Murdaugh
    // Murders, The Vow), The Staircase's 13 episodes, and Wild Crime's
    // seasons. Update deliberately if the heuristic improves.
    expect(disagreements.sort()).toEqual([
      "Making a Murderer: series→episode",
      "Murdaugh Murders: A Southern Scandal: series→episode",
      "The Jinx: series→episode",
      "The Staircase: series→episode",
      "The Vow: series→episode",
      "Wild Crime: season→episode",
    ]);
  });
});

describe("inferKind", () => {
  it("streamer for Netflix/Hulu/Max originals, network otherwise", () => {
    expect(inferKind(show(26101))).toBe("streamer");
    expect(inferKind(show(206816))).toBe("streamer");
    expect(inferKind(show(11105))).toBe("network");
  });
});

describe("refresh policy", () => {
  const now = new Date("2026-12-06T06:00:00Z");

  it("a first walk of a docuseries takes every real season, never Specials", () => {
    expect(
      seasonsToWalk({ caseScope: "series", backfill: "all", walkedBefore: false }, [0, 1, 2]),
    ).toEqual([2, 1]);
  });

  it("a first walk with a full backfill takes the whole back catalogue", () => {
    const all = Array.from({ length: 14 }, (_, i) => i + 1);
    expect(
      seasonsToWalk({ caseScope: "episode", backfill: "all", walkedBefore: false }, all),
    ).toHaveLength(14);
  });

  it("a windowed first walk takes the newest three; later walks the newest two", () => {
    const all = [1, 2, 3, 4, 5];
    expect(
      seasonsToWalk({ caseScope: "episode", backfill: 730, walkedBefore: false }, all),
    ).toEqual([5, 4, 3]);
    expect(
      seasonsToWalk({ caseScope: "series", backfill: "all", walkedBefore: true }, all),
    ).toEqual([5, 4]);
  });

  it("only windowed episodic Sources have a cutoff", () => {
    expect(windowCutoff({ caseScope: "series", backfill: "all", walkedBefore: false }, now)).toBe(
      null,
    );
    expect(windowCutoff({ caseScope: "episode", backfill: "all", walkedBefore: false }, now)).toBe(
      null,
    );
    expect(
      windowCutoff({ caseScope: "episode", backfill: 730, walkedBefore: true }, now)?.toISOString(),
    ).toBe("2024-12-06T06:00:00.000Z");
  });

  it("ended Sources are re-walked monthly, everything else daily", () => {
    const day = 86400_000;
    const ago = (days: number) => new Date(now.getTime() - days * day);
    expect(isDue({ tmdbStatus: null, refreshedAt: null }, now)).toBe(true);
    expect(isDue({ tmdbStatus: "Returning Series", refreshedAt: ago(1) }, now)).toBe(true);
    expect(isDue({ tmdbStatus: "Ended", refreshedAt: ago(1) }, now)).toBe(false);
    expect(isDue({ tmdbStatus: "Canceled", refreshedAt: ago(29) }, now)).toBe(false);
    expect(isDue({ tmdbStatus: "Ended", refreshedAt: ago(30) }, now)).toBe(true);
  });
});

describe("extraction helpers", () => {
  it("recognises identity-free episode titles", () => {
    for (const t of ["Episode 1", "Part 2", "Chapter IV", "Ep. 3", "Volume 2"]) {
      expect(isGenericTitle(t)).toBe(true);
    }
    for (const t of ["Eighteen Years Lost", "Part of the Plan", "Blood Brothers"]) {
      expect(isGenericTitle(t)).toBe(false);
    }
  });

  it("groups by Source for series scope and by season for season scope", () => {
    expect(groupKey("src_64439", "series", 2)).toBe("grp_src_64439");
    expect(groupKey("src_135134", "season", 2)).toBe("grp_src_135134_s2");
    expect(groupKey("src_78", "episode", 34)).toBeNull();
  });

  it("puts the series overview and every episode in one bounded prompt", () => {
    const eps = Array.from({ length: 200 }, (_, i) => ({
      title: `Episode ${i + 1}`,
      overview: "x".repeat(100),
      seasonNumber: 1,
    }));
    const p = groupPrompt("Making a Murderer", "A DNA exoneree becomes a suspect.", eps);
    expect(p.title).toBe("Making a Murderer");
    expect(p.overview).toContain("ONE criminal case");
    expect(p.overview).toContain("A DNA exoneree");
    expect(p.overview).toContain("1. Episode 1:");
    expect(p.overview.length).toBeLessThanOrEqual(6000);
    expect(groupPrompt("Wild Crime", null, eps.slice(0, 1), 2).title).toBe("Wild Crime (season 2)");
  });
});
