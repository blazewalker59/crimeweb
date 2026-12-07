import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import {
  airOrder,
  chapterSpan,
  classifyTelling,
  covers,
  isEnded,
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
    ["atrops", "48 Hours", "crime→crime"],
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
