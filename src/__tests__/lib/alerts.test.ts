import { describe, expect, it } from "vitest";
import type { EventPayload, HarkPending } from "@/lib/alerts";
import { sendHark } from "@/server/hark";
import {
  HARK_LIMITS,
  alertCopy,
  appIconUrl,
  digestCopy,
  isQuiet,
  localMinutes,
  planHark,
  redactUrl,
  safeTitle,
} from "@/lib/alerts";

const payload = (over: Partial<EventPayload> = {}): EventPayload => ({
  caseId: "case_1",
  caseTitle: "Murder of Leslie Preer",
  location: "Chevy Chase, MD",
  sourceName: "20/20",
  stillPath: null,
  ...over,
});
const BASE = "https://crimeweb.example/";

describe("alert copy never spoils", () => {
  it("announces a new story by title, place and first programme", () => {
    expect(alertCopy("new_story", payload(), BASE)).toEqual({
      title: "CrimeWeb",
      body: "New story: Murder of Leslie Preer — Chevy Chase, MD · first told by 20/20",
      summary: "New story: Murder of Leslie Preer",
      url: "https://crimeweb.example/stories/case_1",
      imageUrl: null,
    });
  });

  it.each(["new_chapter", "broke_wide", "ending"] as const)(
    "%s names the story and programme, nothing a telling says",
    (kind) => {
      const copy = alertCopy(kind, payload(), BASE);
      expect(copy.body).toContain("Murder of Leslie Preer");
      expect(JSON.stringify(copy)).not.toMatch(/guilty|convict|sentenc|plea|trial|verdict/i);
      expect(copy.imageUrl).toBeNull();
    },
  );

  it("says an ending arrived, and that the shield is holding it", () => {
    expect(alertCopy("ending", payload(), BASE).body).toBe(
      "An ending has arrived for Murder of Leslie Preer. The spoiler shield is holding it until you get there.",
    );
  });

  it("replaces a title that carries an outcome", () => {
    expect(safeTitle("The Conviction of Kaitlyn Conley")).toBeNull();
    const copy = alertCopy("new_story", payload({ caseTitle: "Guilty Plea in Moscow" }), BASE);
    expect(copy.body).toBe("New story: a new story — Chevy Chase, MD · first told by 20/20");
    expect(alertCopy("new_chapter", payload({ caseTitle: "Acquitted" }), BASE).body).toBe(
      "New chapter: 20/20 has told more of a story you follow.",
    );
  });

  it("escapes the story id in links", () => {
    expect(alertCopy("new_story", payload({ caseId: "a/b c" }), BASE).url).toBe(
      "https://crimeweb.example/stories/a%2Fb%20c",
    );
  });

  it("digests count and list, dropping titles that would spoil", () => {
    const items = ["A", "B", "Convicted C"].map((t, i) => ({
      kind: "new_story" as const,
      payload: payload({ caseTitle: `Story ${t}`, caseId: `c${i}` }),
    }));
    expect(digestCopy(items, BASE, "tonight")).toMatchObject({
      body: "3 new stories tonight: Story A · Story B",
      summary: "3 new stories tonight",
      url: "https://crimeweb.example/stories",
    });
    const mixed = digestCopy(
      [items[0], { kind: "new_chapter", payload: payload() }],
      BASE,
      "today",
    );
    expect(mixed.summary).toBe("1 new story and 1 update today");
  });
});

describe("quiet hours", () => {
  const at = (iso: string) => new Date(iso);
  it("wraps past midnight", () => {
    const q = { start: 22 * 60, end: 7 * 60, timeZone: "UTC" };
    expect(isQuiet(at("2026-12-06T23:30:00Z"), q)).toBe(true);
    expect(isQuiet(at("2026-12-06T06:59:00Z"), q)).toBe(true);
    expect(isQuiet(at("2026-12-06T07:00:00Z"), q)).toBe(false);
    expect(isQuiet(at("2026-12-06T12:00:00Z"), q)).toBe(false);
  });
  it("is read in the reader's time zone", () => {
    // 03:00 UTC is 22:00 the evening before in New York (EST).
    const q = { start: 21 * 60, end: 23 * 60, timeZone: "America/New_York" };
    expect(localMinutes(at("2026-12-06T03:00:00Z"), "America/New_York")).toBe(22 * 60);
    expect(isQuiet(at("2026-12-06T03:00:00Z"), q)).toBe(true);
  });
  it("has none when unset or empty, and survives a bad zone", () => {
    expect(isQuiet(new Date(), { start: null, end: null, timeZone: null })).toBe(false);
    expect(isQuiet(new Date(), { start: 60, end: 60, timeZone: null })).toBe(false);
    expect(localMinutes(at("2026-12-06T10:15:00Z"), "Not/AZone")).toBe(615);
  });
});

describe("planHark", () => {
  const p = (n: number, fresh: boolean): Array<HarkPending> =>
    Array.from({ length: n }, (_, i) => ({
      deliveryId: `${fresh ? "f" : "o"}${i}`,
      kind: "new_story",
      fresh,
      detectedAt: i,
    }));
  const base = {
    digestOnly: false,
    individualSentToday: 0,
    digestsSentToday: 0,
    lastDigestAt: null,
    now: 1e12,
  };

  it("sends three fresh stories alone and digests the rest", () => {
    const plan = planHark([...p(5, true), ...p(4, false)], base);
    expect(plan.individual).toEqual(["f0", "f1", "f2"]);
    expect(plan.digest).toHaveLength(6);
  });
  it("respects the daily individual cap", () => {
    const plan = planHark(p(5, true), {
      ...base,
      individualSentToday: HARK_LIMITS.individualPerDay - 1,
    });
    expect(plan.individual).toEqual(["f0"]);
  });
  it("holds the digest when two went today, or one went within six hours", () => {
    expect(planHark(p(3, false), { ...base, digestsSentToday: 2 }).digest).toEqual([]);
    expect(
      planHark(p(3, false), { ...base, lastDigestAt: base.now - 5 * 3_600_000 }).digest,
    ).toEqual([]);
    expect(
      planHark(p(3, false), { ...base, lastDigestAt: base.now - 6 * 3_600_000 }).digest,
    ).toHaveLength(3);
  });
  it("digest-only sends nothing alone", () => {
    expect(planHark(p(2, true), { ...base, digestOnly: true })).toEqual({
      individual: [],
      digest: ["f0", "f1"],
    });
  });
});

describe("appIconUrl", () => {
  it("is the public PNG mark on an https origin, and nothing locally", () => {
    expect(appIconUrl("https://crimeweb.example/")).toBe("https://crimeweb.example/icon-512.png");
    expect(appIconUrl("http://localhost:3000")).toBeNull();
  });
});

describe("redactUrl", () => {
  it("keeps the origin and drops the credential-bearing path", () => {
    expect(redactUrl("fetch failed: https://hark.fyi/hooks/whk_secret (timeout)")).toBe(
      "fetch failed: https://hark.fyi/… (timeout)",
    );
  });
});

describe("sendHark", () => {
  const URL_ = "https://hark.fyi/hooks/whk_secret";
  const reply =
    (status: number, body = "") =>
    () =>
      Promise.resolve(new Response(body, { status }));

  it("posts Hark's JSON with the idempotency key and only an https image", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const r = await sendHark(
      URL_,
      {
        body: " Hello ",
        title: "CrimeWeb",
        summary: "s",
        url: "https://x/y",
        imageUrl: "http://x/i.jpg",
      },
      "key-1",
      (url, init) => {
        seen = { url, init };
        return Promise.resolve(new Response("{}", { status: 200 }));
      },
    );
    expect(r).toEqual({ ok: true, status: 200 });
    expect(seen!.init.headers).toMatchObject({ "Idempotency-Key": "key-1" });
    expect(JSON.parse(seen!.init.body as string)).toEqual({
      body: "Hello",
      project: "CrimeWeb",
      title: "CrimeWeb",
      summary: "s",
      url: "https://x/y",
    });
  });

  it.each([
    [202, { ok: true }],
    [404, { ok: false, retry: false }],
    [429, { ok: false, retry: true }],
    [400, { ok: false, retry: false }],
    [503, { ok: false, retry: true }],
  ])("maps %i", async (status, expected) => {
    expect(await sendHark(URL_, { body: "x" }, "k", reply(status))).toMatchObject(expected);
  });

  it("never lets the webhook URL into an error", async () => {
    const r = await sendHark(URL_, { body: "x" }, "k", () =>
      Promise.reject(new Error(`connect ECONNREFUSED ${URL_}`)),
    );
    expect(JSON.stringify(r)).not.toContain("whk_secret");
    const echoed = await sendHark(URL_, { body: "x" }, "k", reply(400, `bad request to ${URL_}`));
    expect(JSON.stringify(echoed)).not.toContain("whk_secret");
  });
});
