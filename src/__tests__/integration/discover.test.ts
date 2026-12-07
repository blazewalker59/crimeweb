import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTmdb } from "../fixtures/tmdb/fake";
import { NOW, count, insertSource, resetGraph, rows } from "./_ingest";
import { QUERIES, discover, queryUrl } from "@/server/ingest/discover";

/**
 * Discovery against real D1 and a fake TMDb serving the guardrail fixtures:
 * real docuseries in, dramatisations and off-topic series out, scope inferred,
 * and a repeat run free and inert.
 */

const noWait = () => Promise.resolve();
let fake: ReturnType<typeof fakeTmdb>;

beforeEach(async () => {
  await resetGraph();
  fake = fakeTmdb();
  vi.spyOn(globalThis, "fetch").mockImplementation(fake.fetch);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const run = (opts: { maxNewSources?: number; budget?: number } = {}) =>
  discover("test-key", { now: NOW, sleep: noWait, ...opts });

describe("discover", () => {
  it("adds only documentary true crime, with an inferred case scope", async () => {
    const report = await run();

    expect(
      await rows(
        `SELECT tmdb_id, case_scope, kind, is_curated FROM sources
         WHERE tmdb_id > 0 ORDER BY tmdb_id`,
      ),
    ).toEqual([
      { tmdb_id: 26101, case_scope: "series", kind: "streamer", is_curated: 0 },
      { tmdb_id: 64439, case_scope: "episode", kind: "streamer", is_curated: 0 },
      { tmdb_id: 87600, case_scope: "series", kind: "streamer", is_curated: 0 },
      { tmdb_id: 206816, case_scope: "episode", kind: "streamer", is_curated: 0 },
    ]);
    expect(report.sourcesAdded).toBe(4);

    // Every TV query returns the same fixture page, but each title is decided
    // once per run — the tallies count titles, not query hits.
    expect(report.rejected).toEqual({
      "not a documentary": 6, // 4 TV dramatisations/no-doc + 2 TV-movie films
      denylisted: 1,
      "off-topic subject": 1,
      "not English-language": 1,
      unreleased: 1,
      "no overview": 1,
      "no crime vocabulary": 1,
    });

    // Films: documentaries in, dramatisations out.
    expect(await rows(`SELECT id FROM media_items WHERE kind = 'film' ORDER BY id`)).toEqual([
      { id: "mi_film_1360610" },
      { id: "mi_film_923632" },
    ]);
    expect(report.filmsAdded).toBe(2);
    expect(report.emptyQueries).toEqual([]);
  });

  it("spends one details call per NEW show and none on a repeat run", async () => {
    await run();
    const detailCalls = fake.calls.filter((c) => /^\/tv\/\d+$/.test(c));
    expect(detailCalls.sort()).toEqual(["/tv/206816", "/tv/26101", "/tv/64439", "/tv/87600"]);

    const callsAfterFirst = fake.calls.length;
    const again = await run();
    expect(again.sourcesAdded).toBe(0);
    expect(again.filmsAdded).toBe(0);
    // Only the discover queries themselves; no details for known Sources.
    expect(fake.calls.slice(callsAfterFirst).every((c) => c.startsWith("/discover/"))).toBe(true);
    expect(await count(`SELECT count(*) n FROM sources WHERE tmdb_id > 0`)).toBe(4);
  });

  it("never touches an existing (curated) Source", async () => {
    await insertSource("src_64439", 64439, "Making a Murderer", { caseScope: "series" });
    await run();
    expect(await rows(`SELECT case_scope, is_curated FROM sources WHERE tmdb_id = 64439`)).toEqual([
      { case_scope: "series", is_curated: 1 },
    ]);
    expect(fake.calls).not.toContain("/tv/64439");
  });

  it("caps new Sources per run and defers the rest to a later run", async () => {
    const first = await run({ maxNewSources: 2 });
    expect(first.sourcesAdded).toBe(2);
    expect(first.deferred).toBe(2);
    const second = await run({ maxNewSources: 2 });
    expect(second.sourcesAdded).toBe(2);
    expect(await count(`SELECT count(*) n FROM sources WHERE tmdb_id > 0`)).toBe(4);
  });

  it("stops cleanly when the request budget runs out", async () => {
    const report = await run({ budget: 2 });
    expect(report.budgetExhausted).toBe(true);
    expect(report.tmdbCalls).toBe(2);
  });

  it("asks TMDb for released titles, newest first, with sorts each endpoint supports", () => {
    const tv = queryUrl(
      QUERIES.find((q) => q.path === "tv")!,
      "2026-12-06",
    );
    const movie = queryUrl(
      QUERIES.find((q) => q.path === "movie")!,
      "2026-12-06",
    );
    expect(tv).toContain("sort_by=first_air_date.desc&first_air_date.lte=2026-12-06");
    // `release_date.desc` is not a movie sort; TMDb silently uses popularity.
    expect(movie).toContain(
      "sort_by=primary_release_date.desc&primary_release_date.lte=2026-12-06",
    );
    expect(movie).not.toContain("sort_by=release_date");
  });
});
