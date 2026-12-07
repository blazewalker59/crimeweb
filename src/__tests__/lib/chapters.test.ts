import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import {
  airOrder,
  chapterSpan,
  classifyTelling,
  covers,
  isEnded,
  spans,
  storyPhases,
  watchOrder,
} from "@/lib/chapters";

const telling = (story: string, source: string) => {
  const t = SEED[story].find((x) => x.sourceName === source);
  if (!t) throw new Error(`${story}/${source} not in seed`);
  return t;
};
const span = (story: string, source: string) => {
  const c = classifyTelling(telling(story, source));
  return `${c.opens}→${c.reaches}`;
};

describe("classifyTelling on real seed synopses", () => {
  it.each([
    // story, source, opens→reaches
    ["idaho", "Dateline", "crime→accused"],
    ["idaho", "20/20", "crime→verdict"],
    ["read", "20/20", "trial→verdict"],
    ["menendez", "20/20", "crime→trial"],
    ["menendez", "Dateline", "trial→after"],
    ["vallow", "Dateline", "crime→after"],
    ["petito", "20/20", "after→after"],
    ["preer", "20/20", "crime→accused"],
    ["preer", "Dateline", "crime→accused"],
    ["krug", "48 Hours", "crime→trail"],
    ["han", "48 Hours", "crime→accused"],
    ["bish", "48 Hours", "crime→trail"],
    // "convinced her father is innocent": someone was accused.
    ["atrops", "48 Hours", "crime→accused"],
    // "generations served as top prosecutors" is a profession, not a trial.
    ["murdaugh", "20/20", "crime→crime"],
  ])("%s / %s covers %s", (story, source, expected) => {
    expect(span(story, source)).toBe(expected);
  });

  it("a question is not a chapter: Rossi's 'will he finally face justice?' stops at the accused", () => {
    expect(span("rossi", "Dateline")).toBe("trail→accused");
  });

  it("splits clauses at semicolons, so the assertion before a question still counts", () => {
    // The whole Dateline synopsis is one sentence ending in '?'. Without the
    // semicolon split it would be read as a question and lose 'fugitive'.
    const c = classifyTelling(telling("rossi", "Dateline"));
    expect(c.phases).toContain("accused");
  });

  it("'the murder case' is background, not a telling of the crime", () => {
    // Karen Read: The Verdict — 'the murder case that captivated the country'.
    expect(classifyTelling(telling("read", "20/20")).phases).not.toContain("crime");
  });

  it("a faked death is not a crime scene", () => {
    const c = classifyTelling({ title: "Gone", overview: "He faked his death in 2020." });
    expect(c.phases).not.toContain("crime");
  });

  it("questions may still establish the crime and the trail", () => {
    // 'Who would want to kill Kristil Krug, a mom of three kids?'
    expect(classifyTelling(telling("krug", "20/20")).opens).toBe("crime");
  });

  it("a synopsis with nothing recognisable claims only the crime", () => {
    const c = classifyTelling({ title: "Joe Hunter's Mission", overview: null });
    expect(c).toMatchObject({ opens: "crime", reaches: "crime", phases: [] });
  });

  it("narrates from the synopsis, never the episode title", () => {
    const c = classifyTelling(telling("read", "20/20"));
    expect(c.evidence.verdict).toMatch(/^The girlfriend of a beloved Boston police officer/);
    expect(c.evidence.verdict).not.toMatch(/^Karen Read: The Verdict/);
  });
});

/**
 * Known misses of the first classifier, each pinned on a real synopsis from
 * the local seed (scripts/import-v1-catalogue.sql) or the recorded TMDb
 * fixtures (Making a Murderer), copied verbatim.
 */
const REAL = {
  currin: {
    title: "Lost in the Night: Who Murdered Jessica Currin?",
    overview:
      "In Mayfield, Kentucky, 18-year-old single mother Jessica Currin was brutally murdered in 2000. The case haunted the town for years until a jury convicted Quincy Omar Cross in 2008. What began as a local tragedy has become a national conversation about truth, power, and accountability as Cross's claim of a wrong conviction gains momentum.",
  },
  conley: {
    title: "Poison Twist",
    overview:
      "Kaitlyn Conley was convicted of manslaughter in 2017 after the death of Mary Yoder by poison. Conley maintains she is innocent and continues her fight to overturn the conviction.",
  },
  avery: {
    title: "Season 1",
    overview:
      "In 1985, Steven Avery is convicted of sexual assault and attempted murder. DNA evidence exonerates him 18 years later.",
  },
  dassey: { title: "Season 2", overview: "Brendan Dassey's appeal reaches the federal courts." },
  jenkins: {
    title: "Tonica Jenkins",
    overview:
      "Melissa Latham, a frantic East Cleveland, OH, woman, seeks refuge in a fast-food restaurant after escaping from a deadly assault. Police will sort through contradicting stories to expose a habitual criminal that will stop at nothing to avoid conviction.",
  },
  birchmore: {
    title: "The Betrayal of Sandra Birchmore",
    overview:
      "A February nor'easter closes a Boston-area elementary school; when it reopens, 23-year-old teacher’s aide Sandra Birch more never returns and is found dead in her home days later. Investigators rule the death a suicide, but was it something far more sinister?",
  },
  bish: {
    title: "Help Find Molly Bish's Killer",
    overview:
      "With her sister's murder long unsolved, a woman turns to TikTok pleading for leads. Can you help?",
  },
  lambert: {
    title: "The Prince, The Whiz Kid & The Millionaire",
    overview:
      "When 74-year-old Clifford Lambert goes missing in California, the case eventually reveals a sophisticated web of deception, forged documents, and greed-fueled betrayal—resulting in multiple convictions, one inmate’s death, and a decade-long legal saga that only recently concluded.",
  },
};

describe("known misses, on real synopses", () => {
  it("a guilty plea is not a trial: Kohberger's plea reaches the verdict but skips the trial", () => {
    const c = classifyTelling(telling("idaho", "20/20"));
    expect(`${c.opens}→${c.reaches}`).toBe("crime→verdict");
    expect(c.skips).toEqual(["trial"]);
    expect(covers(c, "trial")).toBe(false);
    expect(covers(c, "verdict")).toBe(true);
    expect(spans(c, "trial")).toBe(true);
  });

  it("a plea alongside a trial skips nothing", () => {
    const c = classifyTelling({
      title: "Twice Tried",
      overview: "After a mistrial, he pleaded guilty on the eve of the retrial.",
    });
    expect(c.skips).toEqual([]);
    expect(c.reaches).toBe("verdict");
  });

  it("pleading NOT guilty is an arraignment, the accused, not a verdict", () => {
    const c = classifyTelling({
      title: "Arraigned",
      overview: "He was arrested in Ohio and pleaded not guilty to all four counts.",
    });
    expect(`${c.opens}→${c.reaches}`).toBe("accused→accused");
  });

  it("pleading for help is not a plea", () => {
    expect(classifyTelling(REAL.bish).phases).not.toContain("verdict");
  });

  it("a wrongful-conviction claim reaches the aftermath (Currin)", () => {
    const c = classifyTelling(REAL.currin);
    expect(`${c.opens}→${c.reaches}`).toBe("crime→after");
  });

  it("a fight to overturn a conviction reaches the aftermath (Conley)", () => {
    expect(classifyTelling(REAL.conley).reaches).toBe("after");
  });

  it("an exoneration reaches the aftermath (Avery)", () => {
    const c = classifyTelling(REAL.avery);
    expect(`${c.opens}→${c.reaches}`).toBe("crime→after");
  });

  it("a legal appeal reaches the aftermath (Dassey)", () => {
    expect(classifyTelling(REAL.dassey).reaches).toBe("after");
  });

  it("a police appeal for witnesses is the trail, not the aftermath", () => {
    const c = classifyTelling({
      title: "Last Seen",
      overview:
        "Police appeal for witnesses after a woman vanishes from a motorway service station.",
    });
    expect(c.phases).toEqual(["crime", "trail"]);
    expect(
      classifyTelling({ title: "x", overview: "Her appeal for help went unanswered." }).phases,
    ).not.toContain("after");
  });

  it("'to avoid conviction' is not a verdict (Tonica Jenkins)", () => {
    expect(classifyTelling(REAL.jenkins).phases).not.toContain("verdict");
  });

  it("multiple convictions reach the verdict (Lambert)", () => {
    expect(classifyTelling(REAL.lambert).reaches).toBe("verdict");
  });

  it("sentencing is the verdict; serving the sentence is after", () => {
    expect(
      classifyTelling({ title: "x", overview: "He faces a sentencing hearing in March." }).reaches,
    ).toBe("verdict");
    expect(
      classifyTelling({ title: "x", overview: "She is serving a life sentence in Ohio." }).reaches,
    ).toBe("after");
    expect(
      classifyTelling({ title: "x", overview: "A judge hands down a death sentence." }).reaches,
    ).toBe("verdict");
  });

  it("a reopened cold case is the trail; a school reopening is not (Birchmore)", () => {
    const reopened = classifyTelling({
      title: "Thirty Years On",
      overview: "In 2019 a new sheriff reopens the case of a girl who vanished in 1989.",
    });
    expect(reopened.phases).toEqual(["crime", "trail"]);
    const school = classifyTelling({
      title: "x",
      overview: "When the school reopens, she is gone.",
    });
    expect(school.phases).not.toContain("trail");
    // Birchmore is still on the trail, by its investigators, not the school.
    expect(classifyTelling(REAL.birchmore).phases).toEqual(["crime", "trail"]);
  });

  it("a grand jury is an indictment, not a trial", () => {
    const c = classifyTelling({
      title: "x",
      overview: "A grand jury indicts the victim's neighbour two years later.",
    });
    expect(c.phases).not.toContain("trial");
    expect(c.reaches).toBe("accused");
  });

  it("'leads to' is not a lead", () => {
    expect(
      classifyTelling({ title: "x", overview: "A quarrel leads to a fatal shooting." }).phases,
    ).toEqual(["crime"]);
  });
});

describe("watchOrder", () => {
  const classified = (story: string) => SEED[story].map((t) => ({ ...t, ...classifyTelling(t) }));

  it("sorts by reach before air date: Dateline's earlier stop goes first for Idaho", () => {
    expect(watchOrder(classified("idaho")).map((t) => t.sourceName)).toEqual(["Dateline", "20/20"]);
  });

  it("puts a later-aired telling first when it stops earlier in the story", () => {
    // Menendez: Dateline aired second but reaches 'after'; 20/20 stops at trial.
    const order = watchOrder(classified("menendez")).map((t) => t.sourceName);
    expect(order).toEqual(["20/20", "Dateline"]);
    // And Karen Read's charge-era Dateline comes before either verdict episode.
    expect(watchOrder(classified("read"))[0].title).toBe("The Night of the Nor'easter");
  });

  it("breaks equal spans by opens, then air date", () => {
    const a = {
      mediaId: "a",
      opens: "trail" as const,
      reaches: "accused" as const,
      releasedAt: "2024-01-01",
    };
    const b = {
      mediaId: "b",
      opens: "crime" as const,
      reaches: "accused" as const,
      releasedAt: "2025-01-01",
    };
    const c = {
      mediaId: "c",
      opens: "crime" as const,
      reaches: "accused" as const,
      releasedAt: "2023-01-01",
    };
    expect(watchOrder([a, b, c]).map((t) => t.mediaId)).toEqual(["c", "b", "a"]);
  });

  it("sorts undated tellings last within their place, and stays stable", () => {
    const x = {
      mediaId: "x",
      opens: "crime" as const,
      reaches: "trail" as const,
      releasedAt: null,
    };
    const y = {
      mediaId: "y",
      opens: "crime" as const,
      reaches: "trail" as const,
      releasedAt: "2020-01-01",
    };
    const z = {
      mediaId: "z",
      opens: "crime" as const,
      reaches: "trail" as const,
      releasedAt: null,
    };
    expect(watchOrder([z, x, y]).map((t) => t.mediaId)).toEqual(["y", "x", "z"]);
    expect(airOrder([z, x, y]).map((t) => t.mediaId)).toEqual(["y", "x", "z"]);
  });
});

describe("chapters", () => {
  it("covers is inclusive of both ends", () => {
    const t = { opens: "trail" as const, reaches: "trial" as const };
    expect(covers(t, "crime")).toBe(false);
    expect(covers(t, "trail")).toBe(true);
    expect(covers(t, "accused")).toBe(true);
    expect(covers(t, "trial")).toBe(true);
    expect(covers(t, "verdict")).toBe(false);
  });

  it("always shows crime through verdict; 'after' only when told", () => {
    expect(storyPhases([{ opens: "crime", reaches: "trail" }])).toHaveLength(5);
    expect(storyPhases([{ opens: "trial", reaches: "after" }])).toContain("after");
  });

  it("a story has an ending once any telling reaches the verdict", () => {
    expect(isEnded([{ reaches: "accused" }])).toBe(false);
    expect(isEnded([{ reaches: "accused" }, { reaches: "verdict" }])).toBe(true);
  });

  it("labels spans with numerals", () => {
    expect(chapterSpan("trail", "verdict")).toBe("Ch. II–V");
    expect(chapterSpan("after", "after")).toBe("Ch. VI");
  });
});
