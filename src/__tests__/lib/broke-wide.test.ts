import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import { pickYourTelling } from "@/lib/broke-wide";

describe("pickYourTelling", () => {
  it("Karen Read: the verdict was told twice; 20/20 aired first and takes the path", () => {
    const wave = SEED.read.filter((t) => t.releasedAt! >= "2025-06-01").map((t) => t.mediaId);
    const p = pickYourTelling(SEED.read, wave)!;
    expect(p.chapter).toBe("verdict");
    expect(p.chapterNumeral).toBe("V");
    const [picked, alt] = p.picks;
    expect(picked).toMatchObject({ sourceName: "20/20", onPath: true });
    expect(picked.why).toBe("Why this one: same ground, and it aired first.");
    expect(alt).toMatchObject({ sourceName: "Dateline", onPath: false });
    expect(alt.why).toMatch(/^Same programme that told Ch\. I–III/);
  });

  it("a same-night tie says so rather than inventing a lead", () => {
    const p = pickYourTelling(
      SEED.sementilli,
      SEED.sementilli.map((t) => t.mediaId),
    )!;
    expect(p.picks.find((x) => x.onPath)?.why).toMatch(/^Same night, same ground/);
  });

  it("has nothing to pick when the tellings complement each other", () => {
    // Idaho: 20/20 reaches the verdict Dateline never told, so both stay on
    // the path.
    expect(
      pickYourTelling(
        SEED.idaho,
        SEED.idaho.map((t) => t.mediaId),
      ),
    ).toBeNull();
  });

  it("explains a pick that covers more of the story", () => {
    // Same reach, but one also tells the crime: the narrower one is the
    // alternate.
    const wide = { ...SEED.krug[0], mediaId: "wide", overview: "She was killed. He was charged." };
    const narrow = {
      ...SEED.krug[1],
      mediaId: "narrow",
      title: "The Setup",
      overview: "Detectives charged him.",
    };
    const p = pickYourTelling([narrow, wide], ["wide", "narrow"])!;
    expect(p.picks.find((x) => x.onPath)?.why).toBe(
      "Why this one: it covers more of the story — Ch. I–III.",
    );
  });

  it("carries no titles or synopses — the page renders those shielded", () => {
    const p = pickYourTelling(
      SEED.read,
      SEED.read.map((t) => t.mediaId),
    );
    expect(p).not.toBeNull();
    expect(JSON.stringify(p)).not.toMatch(/Karen|verdict in the retrial|fate/i);
  });

  it("returns null for a one-telling wave", () => {
    expect(
      pickYourTelling(
        SEED.bish,
        SEED.bish.map((t) => t.mediaId),
      ),
    ).toBeNull();
  });
});
