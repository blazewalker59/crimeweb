import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeTmdb } from "../../fixtures/tmdb/fake";
import { BudgetExhausted, TmdbBudget, TmdbClient, TmdbError } from "@/server/ingest/tmdb";

afterEach(() => {
  vi.restoreAllMocks();
});

function client(budget = 100) {
  const fake = fakeTmdb();
  vi.spyOn(globalThis, "fetch").mockImplementation(fake.fetch);
  const waits: Array<number> = [];
  const c = new TmdbClient("test-key", {
    budget: new TmdbBudget(budget),
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  });
  return { c, fake, waits };
}

describe("TmdbClient", () => {
  it("reads show details and season episodes from fixtures", async () => {
    const { c, fake } = client();
    const show = await c.showDetails(64439);
    expect(show.name).toBe("Making a Murderer");
    const eps = await c.seasonEpisodes(64439, 1);
    expect(eps.map((e) => e.name)).toContain("Eighteen Years Lost");
    expect(fake.calls).toEqual(["/tv/64439", "/tv/64439/season/1"]);
  });

  it("retries a 429, honouring Retry-After", async () => {
    const { c, fake, waits } = client();
    fake.failNext("/tv/26101", 429, 1, { "retry-after": "2" });
    expect((await c.showDetails(26101)).name).toBe("The Keepers");
    expect(waits).toEqual([2000]);
    expect(c.budget.used).toBe(2);
  });

  it("backs off exponentially on 5xx, then gives up", async () => {
    const { c, fake, waits } = client();
    fake.failNext("/tv/26101", 503, 5);
    await expect(c.showDetails(26101)).rejects.toBeInstanceOf(TmdbError);
    expect(waits).toEqual([1000, 2000]);
    expect(c.budget.used).toBe(3);
  });

  it("does not retry a 404 (a bad id stays bad)", async () => {
    const { c, waits } = client();
    await expect(c.showDetails(123456789)).rejects.toThrow("TMDb 404");
    expect(waits).toEqual([]);
  });

  it("refuses a show with no real seasons — the id is wrong, not the show empty", async () => {
    const fake = fakeTmdb({
      shows: { "5": { id: 5, name: "x", seasons: [{ season_number: 0 }] } },
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(fake.fetch);
    await expect(new TmdbClient("k").showDetails(5)).rejects.toThrow("no seasons");
  });

  it("stops with BudgetExhausted once the run's budget is spent", async () => {
    const { c, fake } = client(2);
    await c.showDetails(64439);
    await c.seasonEpisodes(64439, 1);
    await expect(c.seasonEpisodes(64439, 2)).rejects.toBeInstanceOf(BudgetExhausted);
    expect(fake.calls).toHaveLength(2);
  });
});
