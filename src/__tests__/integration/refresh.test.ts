import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTmdb } from "../fixtures/tmdb/fake";
import { NOW, count, exec, insertSource, resetGraph, rows } from "./_ingest";
import type { Catalogue } from "@/server/ingest/refresh";
import type { CuratedShow } from "@/server/ingest/catalogue";
import { refreshEpisodes, seedCuratedSources } from "@/server/ingest/refresh";

/**
 * Refresh against real D1 and a fake TMDb: scope-aware season walks,
 * idempotency, resumability under the request budget, and the guardrail
 * re-check on discovered Sources.
 */

const show = (
  tmdbId: number,
  name: string,
  caseScope: CuratedShow["caseScope"],
  backfill: CuratedShow["backfill"],
): CuratedShow => ({
  tmdbId,
  name,
  firstAired: 2000,
  network: "test",
  kind: "streamer",
  caseScope,
  backfill,
  since: 2,
});

const CATALOGUE: Catalogue = {
  shows: [
    show(64439, "Making a Murderer", "series", "all"),
    show(135134, "Wild Crime", "season", "all"),
    show(11105, "Forensic Files", "episode", 730),
  ],
  films: [{ tmdbId: 1360610, title: "The Menendez Brothers", year: 2024, since: 2 }],
};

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

const run = (opts: { budget?: number; now?: Date } = {}) =>
  refreshEpisodes("test-key", { catalogue: CATALOGUE, sleep: noWait, now: NOW, ...opts });

describe("seedCuratedSources", () => {
  it("inserts the catalogue plus the films bucket, and is idempotent", async () => {
    expect(await seedCuratedSources(NOW, CATALOGUE)).toEqual({ seeded: 3, updated: 0 });
    expect(await seedCuratedSources(NOW, CATALOGUE)).toEqual({ seeded: 0, updated: 0 });
    expect(await count(`SELECT count(*) n FROM sources`)).toBe(4);
    expect(await rows(`SELECT id, case_scope, is_curated FROM sources ORDER BY id`)).toEqual([
      { id: "src_11105", case_scope: "episode", is_curated: 1 },
      { id: "src_135134", case_scope: "season", is_curated: 1 },
      { id: "src_64439", case_scope: "series", is_curated: 1 },
      { id: "src_films", case_scope: "episode", is_curated: 1 },
    ]);
  });

  it("promotes a previously discovered Source to the catalogue's scope", async () => {
    await insertSource("src_64439", 64439, "Making a Murderer (discovered)", {
      caseScope: "episode",
      curated: false,
    });
    expect(await seedCuratedSources(NOW, CATALOGUE)).toEqual({ seeded: 2, updated: 1 });
    expect(
      await rows(`SELECT name, case_scope, is_curated FROM sources WHERE id = 'src_64439'`),
    ).toEqual([{ name: "Making a Murderer (discovered)", case_scope: "series", is_curated: 1 }]);
  });
});

describe("refreshEpisodes", () => {
  it("walks every season of a docuseries, skips unaired episodes, ingests curated films", async () => {
    const report = await run();
    expect(report.errors).toEqual([]);
    expect(report.budgetExhausted).toBe(false);

    // Making a Murderer: both parts, minus the 2099 placeholder episode.
    expect(await count(`SELECT count(*) n FROM media_items WHERE source_id = 'src_64439'`)).toBe(5);
    expect(await count(`SELECT count(*) n FROM media_items WHERE title = 'Episode 11'`)).toBe(0);
    // Wild Crime: all three seasons.
    expect(
      await rows(
        `SELECT season_number s, count(*) n FROM media_items WHERE source_id = 'src_135134'
         GROUP BY s ORDER BY s`,
      ),
    ).toEqual([
      { s: 1, n: 2 },
      { s: 2, n: 2 },
      { s: 3, n: 1 },
    ]);
    // The film, under the films bucket.
    expect(await rows(`SELECT id, kind, source_id FROM media_items WHERE kind = 'film'`)).toEqual([
      { id: "mi_film_1360610", kind: "film", source_id: "src_films" },
    ]);

    // Forensic Files with a 730-day window: newest three seasons fetched,
    // nothing aired since 2010, so it is flagged rather than silently empty.
    expect(fake.calls).toContain("/tv/11105/season/12");
    expect(fake.calls).not.toContain("/tv/11105/season/11");
    expect(report.emptySources).toEqual(["Forensic Files"]);

    // Overview and status are stored for extraction and scheduling.
    expect(
      await rows(`SELECT tmdb_status, overview IS NOT NULL o FROM sources WHERE id = 'src_64439'`),
    ).toEqual([{ tmdb_status: "Ended", o: 1 }]);
    expect(
      await count(`SELECT count(*) n FROM media_items WHERE extraction_status = 'pending'`),
    ).toBe(11);
  });

  it("is idempotent: a second run the same day inserts nothing and skips ended shows", async () => {
    await run();
    const callsAfterFirst = fake.calls.length;
    const second = await run();
    expect(second.episodesInserted).toBe(0);
    expect(second.filmsInserted).toBe(0);
    // Making a Murderer and Forensic Files are Ended: not re-walked for 30
    // days. Wild Crime is returning: re-walked, newest two seasons only.
    expect(second.sourcesSkipped).toBe(2);
    expect(fake.calls.slice(callsAfterFirst)).toEqual([
      "/tv/135134",
      "/tv/135134/season/3",
      "/tv/135134/season/2",
    ]);
    expect(await count(`SELECT count(*) n FROM media_items`)).toBe(11);
  });

  it("re-walks an ended show after 30 days", async () => {
    await run();
    const later = new Date(NOW.getTime() + 31 * 86400_000);
    const report = await run({ now: later });
    expect(report.sourcesSkipped).toBe(0);
    expect(report.sourcesWalked).toBe(3);
  });

  it("resumes where it stopped when the request budget runs out", async () => {
    // 1 film + Making a Murderer's details + 1 of its 2 seasons.
    const first = await run({ budget: 3 });
    expect(first.budgetExhausted).toBe(true);
    // The interrupted walk is NOT stamped, so it is redone in full next run.
    expect(await count(`SELECT count(*) n FROM sources WHERE refreshed_at IS NOT NULL`)).toBe(0);

    const second = await run();
    expect(second.budgetExhausted).toBe(false);
    expect(await count(`SELECT count(*) n FROM sources WHERE refreshed_at IS NOT NULL`)).toBe(3);
    expect(await count(`SELECT count(*) n FROM media_items`)).toBe(11);
  });

  it("classifies a pre-ADR-0005 discovered Source on its first walk", async () => {
    // Added by the old discovery with the column default.
    await insertSource("src_26101", 26101, "The Keepers", { curated: false });
    await exec(`UPDATE sources SET kind = 'network' WHERE id = 'src_26101'`);
    fake = fakeTmdb({
      seasons: {
        "26101/1": [
          {
            id: 9261001,
            name: "The Murder",
            overview: "Sister Cathy Cesnik is killed.",
            air_date: "2017-05-19",
            season_number: 1,
            episode_number: 1,
            still_path: null,
          },
        ],
      },
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(fake.fetch);

    await run();
    expect(
      await rows(`SELECT case_scope, kind, is_curated FROM sources WHERE id = 'src_26101'`),
    ).toEqual([{ case_scope: "series", kind: "streamer", is_curated: 0 }]);
    expect(await count(`SELECT count(*) n FROM media_items WHERE source_id = 'src_26101'`)).toBe(1);

    // A later human correction is not overwritten by later walks.
    await exec(`UPDATE sources SET case_scope = 'episode' WHERE id = 'src_26101'`);
    await run({ now: new Date(NOW.getTime() + 31 * 86400_000) });
    expect(await rows(`SELECT case_scope FROM sources WHERE id = 'src_26101'`)).toEqual([
      { case_scope: "episode" },
    ]);
  });

  it("re-screens discovered Sources and ingests nothing from one that fails", async () => {
    // Added by an older, unguarded discovery: the 2022 HBO drama.
    await insertSource("src_122196", 122196, "The Staircase (drama)", { curated: false });
    const report = await run();
    expect(report.rejectedSources).toEqual(["The Staircase (drama): not a documentary"]);
    expect(await count(`SELECT count(*) n FROM media_items WHERE source_id = 'src_122196'`)).toBe(
      0,
    );
    expect(fake.calls).not.toContain("/tv/122196/season/1");
  });
});
