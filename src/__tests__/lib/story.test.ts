import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import type { Person } from "@/lib/spoiler-shield";
import type { ReaderState, StoryCase, TellingRow } from "@/lib/story";
import { waves } from "@/lib/convergence";
import { buildStory, narrateWaves, pathAndAlternates, recapLine } from "@/lib/story";
import { classifyTelling, watchOrder } from "@/lib/chapters";

const kase = (id: string, displayTitle: string): StoryCase => ({
  id,
  displayTitle,
  summary: null,
  location: null,
  occurredYear: null,
  isProvisional: false,
});

const wavesOf = (tellings: Array<TellingRow>) =>
  waves(
    tellings.map((t) => ({
      mediaId: t.mediaId,
      caseId: "c",
      sourceId: t.sourceName,
      sourceName: t.sourceName,
      title: t.title,
      releasedAt: t.releasedAt!,
    })),
  );

const reader = (over: Partial<ReaderState> = {}): ReaderState => ({
  watched: new Set(),
  following: null,
  shield: true,
  ...over,
});

const idaho = (r: ReaderState) =>
  buildStory({
    case: kase("case_dev_idaho", "University of Idaho killings"),
    people: [{ name: "Bryan Kohberger", role: "perpetrator" }] satisfies Array<Person>,
    tellings: SEED.idaho,
    waves: wavesOf(SEED.idaho),
    reader: r,
  });

const id = (story: string, source: string) =>
  SEED[story].find((t) => t.sourceName === source)!.mediaId;

describe("buildStory — the spoiler shield", () => {
  it("with nothing watched, ships no outcome and no accused name anywhere", () => {
    const s = idaho(reader());
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/guilty|Kohberger/i);
    expect(s.place).toBe(0);
    expect(s.chapters[0]).toMatchObject({ sealed: false, title: [{ text: "The Crime" }] });
    expect(s.chapters.slice(1).every((ch) => ch.sealed)).toBe(true);
    // A sealed chapter ships no narration at all.
    expect(s.chapters.slice(1).every((ch) => ch.narration === null)).toBe(true);
    expect(s.people[0].name).toEqual([{ sealed: "Bryan Kohberger".length }]);
    expect(s.endingSealed).toBe(true);
  });

  it("opens up to the reader's place once they've watched, and keeps the rest sealed", () => {
    const s = idaho(reader({ watched: new Set([id("idaho", "Dateline")]) }));
    expect(s.placeTitle).toBe("The Accused");
    const dateline = s.order.find((t) => t.sourceName === "Dateline")!;
    expect(dateline.sealed).toBe(false);
    expect(JSON.stringify(dateline)).toContain("Kohberger");
    const twenty = s.order.find((t) => t.sourceName === "20/20")!;
    expect(twenty.sealed).toBe(true);
    expect(twenty.stillPath).toBeNull();
    // The outcome stays sealed; the accused's name doesn't — the reader has
    // already watched a telling that reaches the accused.
    expect(JSON.stringify(twenty)).not.toMatch(/guilty/i);
    expect(JSON.stringify(twenty)).toContain("Kohberger");
    expect(s.chapters.map((ch) => ch.state)).toEqual(["seen", "seen", "seen", "unseen", "unseen"]);
    expect(s.next?.sourceName).toBe("20/20");
    expect(s.chapters.find((ch) => ch.isNext)?.phase).toBe("trial");
  });

  it("with the shield down, marks what it would have hidden instead of hiding it", () => {
    const s = idaho(reader({ shield: false }));
    const twenty = s.order.find((t) => t.sourceName === "20/20")!;
    expect(twenty.sealed).toBe(false);
    expect(twenty.overview).toContainEqual({ revealed: "guilty plea" });
    expect(s.chapters[4].title).toEqual([{ revealed: "The Verdict" }]);
    expect(s.endingSealed).toBe(false);
  });

  it("never seals a telling the reader has watched", () => {
    const s = idaho(reader({ watched: new Set([id("idaho", "20/20")]) }));
    expect(s.order.every((t) => !t.sealed)).toBe(true);
    expect(JSON.stringify(s)).toContain("guilty plea");
    expect(s.next).toBeNull();
  });
});

describe("buildStory — order, progress and following", () => {
  it("shows story order against air order with a narrator's note", () => {
    const s = buildStory({
      case: kase("m", "Menendez killings"),
      people: [],
      tellings: SEED.menendez,
      waves: wavesOf(SEED.menendez),
      reader: reader(),
    });
    expect(s.ordersDiffer).toBe(false);
    expect(s.orderNote).toMatch(/agree/);

    const read = buildStory({
      case: kase("r", "Death of John O'Keefe"),
      people: [{ name: "Karen Read", role: "suspect" }],
      tellings: SEED.read,
      waves: wavesOf(SEED.read),
      reader: reader(),
    });
    expect(read.order.map((t) => t.airRank)).toEqual([1, 2, 3]);
    expect(read.ended).toBe(true);
    expect(read.spanDays).toBe(244);
  });

  it("keeps one telling of a chapter on the path and marks the other an alternate", () => {
    const s = buildStory({
      case: kase("r", "Death of John O'Keefe"),
      people: [],
      tellings: SEED.read,
      waves: wavesOf(SEED.read),
      reader: reader(),
    });
    expect(s.order.filter((t) => t.alternate).map((t) => t.title)).toEqual([
      [{ text: "Center of the Storm" }],
    ]);
  });

  it("a watched alternate takes the path, and its twin steps aside", () => {
    const ordered = watchOrder(SEED.read.map((t) => ({ ...t, ...classifyTelling(t) })));
    const storm = id("read", "Dateline") === ordered[0].mediaId ? ordered[2] : ordered[2];
    const alt = pathAndAlternates(ordered, new Set([storm.mediaId]));
    expect(alt.has(storm.mediaId)).toBe(false);
    expect(alt.size).toBe(1);
  });

  it("flags a new chapter since the last visit, and whether it goes before what you've seen", () => {
    const early: TellingRow = {
      ...SEED.rossi[0],
      mediaId: "early",
      title: "How It Began",
      overview: "A woman is killed in 2008.",
      releasedAt: "2026-03-01",
    };
    const tellings = [...SEED.rossi, early];
    const s = buildStory({
      case: kase("rossi", "Nicholas Rossi fugitive case"),
      people: [{ name: "Nicholas Rossi", role: "perpetrator" }],
      tellings,
      waves: wavesOf(tellings),
      reader: reader({
        watched: new Set([id("rossi", "Dateline")]),
        following: { since: "2025-01-01", lastSeenAt: "2025-12-01" },
      }),
    });
    expect(s.newCount).toBe(2);
    expect(s.order[0].mediaId).toBe("early");
    expect(s.newGoesEarlier).toBe(true);
    expect(s.following).toBe(true);
  });

  it("narrates each synopsis clause once, in the earliest chapter it fits", () => {
    const s = idaho(reader({ shield: false }));
    const lines = s.chapters.flatMap((ch) => (ch.narration ? [JSON.stringify(ch.narration)] : []));
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("recaps only what the reader has watched", () => {
    const s = idaho(reader({ watched: new Set([id("idaho", "Dateline")]) }));
    expect(s.previously).toHaveLength(1);
    expect(s.previously[0].line).toMatch(/^In the early morning hours of November 13, 2022/);
    expect(idaho(reader()).previously).toEqual([]);
  });

  it("counts chapters told, seen and untold", () => {
    const s = buildStory({
      case: kase("k", "Murder of Kristil Krug"),
      people: [],
      tellings: SEED.krug,
      waves: wavesOf(SEED.krug),
      reader: reader({ watched: new Set([SEED.krug[0].mediaId]) }),
    });
    expect(s.progress).toEqual({ chapters: 5, told: 2, seen: 2, watched: 1, tellings: 2 });
    expect(s.chapters.filter((ch) => ch.state === "untold").map((ch) => ch.numeral)).toEqual([
      "III",
      "IV",
      "V",
    ]);
    expect(s.ended).toBe(false);
  });

  it("leaves unconfirmed links out of the order", () => {
    const proposed = { ...SEED.krug[1], status: "proposed" as const };
    const s = buildStory({
      case: kase("k", "Murder of Kristil Krug"),
      people: [],
      tellings: [SEED.krug[0], proposed],
      waves: [],
      reader: reader(),
    });
    expect(s.order).toHaveLength(1);
    expect(s.unconfirmed).toHaveLength(1);
  });
});

describe("buildStory — a plea skips the trial", () => {
  const plea = id("idaho", "20/20");

  it("shows the trial as skipped, not told, once the reader is past it", () => {
    const s = idaho(reader({ watched: new Set([plea]) }));
    const trial = s.chapters.find((ch) => ch.phase === "trial")!;
    expect(trial.state).toBe("skipped");
    expect(trial.tellings).toEqual([]);
    expect(s.chapters.find((ch) => ch.phase === "verdict")!.state).toBe("seen");
    // Passing over the trial counts as having seen that part of the story.
    expect(s.progress.seen).toBe(5);
    expect(s.order.find((t) => t.mediaId === plea)!.skips).toEqual(["trial"]);
  });

  it("with the shield down and nothing watched, the skip is shown and marked", () => {
    const s = idaho(reader({ shield: false }));
    expect(s.chapters.find((ch) => ch.phase === "trial")!.state).toBe("skipped");
  });

  it("never ships the skip while the trial is sealed: that would give the plea away", () => {
    const s = idaho(reader());
    const trial = s.chapters.find((ch) => ch.phase === "trial")!;
    expect(trial.sealed).toBe(true);
    expect(trial.state).toBe("unseen");
    expect(trial.tellings).toEqual([plea]);
    expect(s.order.every((t) => t.skips.length === 0)).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/skipped/);
  });
});

describe("docuseries and films", () => {
  const ep = (n: number, title: string, overview: string): TellingRow => ({
    mediaId: `ds${n}`,
    sourceName: "A Body in the Snow",
    title,
    overview,
    stillPath: null,
    kind: "episode",
    releasedAt: "2025-06-20",
    status: "confirmed",
    seasonNumber: 1,
    episodeNumber: n,
    caseScope: "series",
  });
  const series = [
    ep(3, "Part Three", "A second jury hears the case. The verdict."),
    ep(1, "Part One", "A police officer is found dead in the snow."),
    // Names no phase: classified alone it would sort back to Chapter I.
    ep(2, "Part Two", "The town takes sides."),
  ];
  const film: TellingRow = {
    ...SEED.read[0],
    mediaId: "film",
    sourceName: "Documentary films",
    kind: "film",
    title: "A Film",
    overview: "Investigators charged his girlfriend.",
  };
  const story = (r = reader()) =>
    buildStory({
      case: kase("r", "Death of John O'Keefe"),
      people: [{ name: "Karen Read", role: "suspect" }],
      tellings: [...SEED.read, ...series, film],
      waves: [],
      reader: r,
    });

  it("keeps a docuseries in episode order, its episodes never alternates", () => {
    const s = story();
    const ds = s.order.filter((t) => t.sourceName === "A Body in the Snow");
    expect(ds.map((t) => t.episodeLabel)).toEqual(["S1 E1", "S1 E2", "S1 E3"]);
    expect(ds.every((t) => !t.alternate)).toBe(true);
    // Part Two inherits Part One's reach rather than falling back to Chapter I.
    expect(ds[1].opens).toBe("crime");
  });

  it("calls a film a film", () => {
    const s = story();
    expect(s.order.find((t) => t.mediaId === "film")?.sourceName).toBe("Film");
    expect(s.sources).toContain("a film");
    expect(s.sources).not.toContain("Documentary films");
  });

  it("unseals the accused's name once the reader's place reaches the accused", () => {
    const before = JSON.stringify(story().order);
    expect(before).not.toContain("Karen");
    const after = JSON.stringify(story(reader({ watched: new Set(["film"]) })).order);
    expect(after).toContain("Karen Read");
  });
});

describe("narrateWaves", () => {
  it("narrates a revival that breaks wide a day later", () => {
    expect(narrateWaves(wavesOf(SEED.read))).toEqual([
      "Dateline tells it first, on Oct 18, 2024.",
      "The story goes quiet for 8 months. Then 20/20 brings it back, Jun 18, 2025 — a revival.",
      "Dateline follows 1 day later.",
      "By Jun 19, 2025 it has broken wide.",
    ]);
  });

  it("narrates a same-night convergence as a tie", () => {
    expect(narrateWaves(wavesOf(SEED.sementilli))).toEqual([
      "20/20 and Dateline tell it the same night, Apr 11, 2025.",
      "Two programmes, one night: it breaks wide.",
    ]);
  });
});

describe("recapLine", () => {
  it("takes the first two sentences", () => {
    expect(recapLine("One. Two? Three!")).toBe("One. Two?");
    expect(recapLine(null)).toBe("");
  });
});
