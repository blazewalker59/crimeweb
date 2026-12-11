import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { Telling } from "@/lib/coverage";
import {
  FILMS_SOURCE_ID,
  caseOverview,
  coverageOf,
  humanGap,
  programKey,
  programName,
  tallyLabel,
} from "@/lib/coverage";

let n = 0;
function t(sourceId: string, releasedAt: string | null, over: Partial<Telling> = {}): Telling {
  n++;
  const names: Record<string, string> = {
    dl: "Dateline",
    "2020": "20/20",
    "48h": "48 Hours",
    mam: "Making a Murderer",
    wild: "Wild Crime",
    src_films: "Documentary films",
  };
  return {
    mediaId: over.mediaId ?? `m${n}`,
    sourceId,
    sourceName: names[sourceId] ?? sourceId,
    caseScope: "episode",
    title: `Episode ${n}`,
    releasedAt,
    seasonNumber: null,
    episodeNumber: null,
    status: "confirmed",
    ...over,
  };
}

describe("coverageOf", () => {
  it("is first time covered when nothing aired before it", () => {
    const subject = t("dl", "2026-01-23");
    const c = coverageOf(subject, [subject]);
    expect(c.status).toBe("first");
    expect(c.prior).toEqual([]);
    expect(c.sameProgram).toEqual([]);
    expect(c.otherPrograms).toEqual([]);
  });

  it("is still first when the other coverage came later, listed under since", () => {
    const subject = t("dl", "2020-03-01");
    const later = t("48h", "2023-03-01");
    const c = coverageOf(subject, [subject, later]);
    expect(c.status).toBe("first");
    expect(c.since.map((x) => [x.mediaId, x.gap])).toEqual([[later.mediaId, "3 years later"]]);
  });

  it("tells the same program revisiting apart from other programs", () => {
    const subject = t("dl", "2026-01-23");
    const dl2019 = t("dl", "2019-05-10");
    const h2021 = t("48h", "2021-02-06");
    const h2016 = t("48h", "2016-10-01");
    const c = coverageOf(subject, [subject, dl2019, h2021, h2016]);

    expect(c.status).toBe("before");
    expect(c.sameProgram).toEqual([
      expect.objectContaining({ name: "Dateline", sameProgram: true, count: 1, years: [2019] }),
    ]);
    expect(c.otherPrograms).toEqual([
      expect.objectContaining({
        name: "48 Hours",
        sameProgram: false,
        count: 2,
        years: [2016, 2021],
      }),
    ]);
    // Newest first, each with how far back it was.
    expect(c.prior.map((p) => [p.program, p.sameProgram, p.gap])).toEqual([
      ["48 Hours", false, "5 years earlier"],
      ["Dateline", true, "7 years earlier"],
      ["48 Hours", false, "9 years earlier"],
    ]);
  });

  it("orders other programs by their most recent coverage", () => {
    const subject = t("dl", "2026-01-01");
    const c = coverageOf(subject, [subject, t("48h", "2018-01-01"), t("2020", "2024-06-01")]);
    expect(c.otherPrograms.map((p) => p.name)).toEqual(["20/20", "48 Hours"]);
  });

  it("doesn't count a same-day airing as before", () => {
    const subject = t("dl", "2026-01-23");
    const sameDay = t("2020", "2026-01-23");
    const c = coverageOf(subject, [subject, sameDay]);
    expect(c.status).toBe("first");
    expect(c.since.map((x) => x.gap)).toEqual(["same day"]);
  });

  it("ignores proposed links and undated tellings", () => {
    const subject = t("dl", "2026-01-23");
    const c = coverageOf(subject, [
      subject,
      t("48h", "2019-01-01", { status: "proposed" }),
      t("2020", null),
    ]);
    expect(c.status).toBe("first");
    expect(c.since).toEqual([]);
  });

  it("counts every dated telling as prior when the subject itself is undated", () => {
    const subject = t("dl", null);
    const c = coverageOf(subject, [subject, t("48h", "2019-01-01")]);
    expect(c.status).toBe("before");
    expect(c.otherPrograms.map((p) => p.name)).toEqual(["48 Hours"]);
  });

  it("counts a docuseries as one prior telling, dated by its first episode", () => {
    const subject = t("dl", "2026-01-23");
    const series = [1, 2, 3].map((ep) =>
      t("mam", ep < 3 ? "2015-12-18" : "2018-10-19", {
        caseScope: "series",
        seasonNumber: ep < 3 ? 1 : 2,
        episodeNumber: ep,
      }),
    );
    const c = coverageOf(subject, [subject, ...series]);
    expect(c.prior).toHaveLength(1);
    expect(c.prior[0].releasedAt).toBe("2015-12-18");
    expect(c.otherPrograms).toEqual([
      expect.objectContaining({ name: "Making a Murderer", count: 1, years: [2015] }),
    ]);
  });

  it("never treats a docuseries' own episodes as prior coverage of each other", () => {
    const ep1 = t("mam", "2015-12-18", { caseScope: "series", episodeNumber: 1 });
    const ep9 = t("mam", "2018-10-19", { caseScope: "series", episodeNumber: 9 });
    const dl = t("dl", "2016-01-15");
    const c = coverageOf(ep9, [ep1, ep9, dl]);
    expect(c.prior.map((p) => p.program)).toEqual(["Dateline"]);
    expect(c.sameProgram).toEqual([]);
  });

  it("treats another season of a season-scope show as the same program revisiting", () => {
    const s1 = t("wild", "2021-03-01", { caseScope: "season", seasonNumber: 1 });
    const s1b = t("wild", "2021-03-01", { caseScope: "season", seasonNumber: 1 });
    const s3 = t("wild", "2024-03-01", { caseScope: "season", seasonNumber: 3 });
    const c = coverageOf(s3, [s1, s1b, s3]);
    expect(c.sameProgram).toEqual([expect.objectContaining({ name: "Wild Crime", count: 1 })]);
    // Its own season's episodes are parts, not prior coverage.
    expect(coverageOf(s1b, [s1, s1b]).status).toBe("first");
  });

  it("treats each documentary film as its own program", () => {
    const filmA = t("src_films", "2017-01-01", { title: "Truth and Lies" });
    const filmB = t("src_films", "2024-01-01", { title: "The Menendez Brothers" });
    const c = coverageOf(filmB, [filmA, filmB]);
    expect(c.sameProgram).toEqual([]);
    expect(c.otherPrograms).toEqual([
      expect.objectContaining({ name: "Truth and Lies", film: true }),
    ]);
  });
});

describe("humanGap", () => {
  it.each([
    [0, "same day"],
    [1, "1 day"],
    [13, "13 days"],
    [14, "2 weeks"],
    [59, "8 weeks"],
    [60, "2 months"],
    [365, "12 months"],
    [729, "24 months"],
    [730, "2 years"],
    [-2200, "6 years"],
  ])("%i days is %s", (days, label) => {
    expect(humanGap(days)).toBe(label);
  });
});

describe("tallyLabel", () => {
  it("names the program and the years, the last three at most", () => {
    const base = { key: "k", name: "48 Hours", film: false, sameProgram: false, lastDate: "" };
    expect(tallyLabel({ ...base, count: 1, years: [2019] })).toBe("48 Hours 2019");
    expect(tallyLabel({ ...base, count: 4, years: [2001, 2010, 2016, 2021] })).toBe(
      "48 Hours … 2010, 2016, 2021",
    );
  });
});

describe("caseOverview", () => {
  it("lists newest first, marking first coverage, new programs and revisits", () => {
    const o = caseOverview([
      t("dl", "2019-05-10", { mediaId: "dl1" }),
      t("48h", "2021-02-06", { mediaId: "h1" }),
      t("dl", "2026-01-23", { mediaId: "dl2" }),
      t("dl", "2023-01-01", { mediaId: "dl3" }),
    ]);
    expect(o.entries.map((e) => [e.tellings[0].mediaId, e.note, e.ordinal])).toEqual([
      ["dl2", "revisit", 3],
      ["dl3", "revisit", 2],
      ["h1", "new-program", 1],
      ["dl1", "first", 1],
    ]);
    expect(o.programs).toEqual([
      { key: "dl", name: "Dateline", count: 3 },
      { key: "48h", name: "48 Hours", count: 1 },
    ]);
    expect([o.firstDate, o.lastDate]).toEqual(["2019-05-10", "2026-01-23"]);
  });

  it("credits programs airing on the same first day as both first", () => {
    const o = caseOverview([t("dl", "2020-01-01"), t("2020", "2020-01-01")]);
    expect(o.entries.map((e) => e.note)).toEqual(["first", "first"]);
  });

  it("folds a docuseries into one entry spanning its air dates", () => {
    const o = caseOverview([
      t("mam", "2018-10-19", { caseScope: "series", seasonNumber: 2, episodeNumber: 1 }),
      t("mam", "2015-12-18", { caseScope: "series", seasonNumber: 1, episodeNumber: 2 }),
      t("mam", "2015-12-18", { caseScope: "series", seasonNumber: 1, episodeNumber: 1 }),
      t("dl", "2016-01-15"),
    ]);
    expect(o.entries).toHaveLength(2);
    const series = o.entries.find((e) => e.program === "Making a Murderer")!;
    expect(series.tellings.map((x) => [x.seasonNumber, x.episodeNumber])).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
    ]);
    expect([series.releasedAt, series.lastReleasedAt, series.note]).toEqual([
      "2015-12-18",
      "2018-10-19",
      "first",
    ]);
    expect(o.entries.find((e) => e.program === "Dateline")!.note).toBe("new-program");
    expect(o.lastDate).toBe("2018-10-19");
  });

  it("shows proposed links unannotated and leaves them out of the counts", () => {
    const o = caseOverview([t("dl", "2020-01-01"), t("48h", "2024-01-01", { status: "proposed" })]);
    expect(o.entries.map((e) => [e.program, e.proposed, e.note])).toEqual([
      ["48 Hours", true, null],
      ["Dateline", false, "first"],
    ]);
    expect(o.programs.map((p) => p.name)).toEqual(["Dateline"]);
  });
});

const telling = gen.record({
  sourceId: gen.constantFrom("dl", "2020", FILMS_SOURCE_ID),
  mediaId: gen.constantFrom("m1", "m2", "m3"),
  sourceName: gen.constantFrom("Dateline", "20/20", "Documentary films"),
  title: gen.constantFrom("A Perfect Spring Morning", "The Staircase"),
});

propTest(
  "programKey is one program per Source, except each film is its own program",
  property(telling, telling, (a, b, cx) => {
    const same = programKey(a) === programKey(b);
    const film = a.sourceId === FILMS_SOURCE_ID;
    cx.collect(`${film ? "film" : "show"}:${same ? "same" : "different"}`);
    // Same key exactly when it's the same show, or the very same film.
    expect(same, "same-program-iff").toBe(
      a.sourceId === b.sourceId && (!film || a.mediaId === b.mediaId),
    );
    // A reader always gets a name: the film's title, or the show's.
    expect(programName(a), "program-name").toBe(film ? a.title : a.sourceName);
    expect(programName(a).length > 0, "program-name-non-empty").toBe(true);
  }),
);
