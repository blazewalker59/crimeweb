import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import { exec, insertCase, insertItem, insertSource, resetGraph } from "./_ingest";
import * as schema from "@/db/schema";
import {
  loadCasePage,
  loadFeedSources,
  loadLatest,
  resolveCaseId,
  searchCoverage,
} from "@/server/coverage-data";

/**
 * The Latest feed, the case page and search against real D1: which items the
 * feed lists, how it pages, and which links count as coverage are decided in
 * SQL, so they are pinned here (the relating itself is unit-tested in
 * lib/coverage.test.ts).
 */

const d = drizzle(env.DB, { schema });
const NOW = new Date("2026-01-25T12:00:00Z");

async function link(
  mediaId: string,
  caseId: string,
  status: "confirmed" | "proposed" | "rejected" = "confirmed",
) {
  await exec(
    `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
     VALUES (?, ?, ?, 0.9, 'llm', ?, unixepoch())`,
    `cov_${mediaId}_${caseId}`,
    mediaId,
    caseId,
    status,
  );
}

const aired = (id: string, sourceId: string, released: string, status = "extracted") =>
  insertItem(id, sourceId, `Title ${id}`, { released, status });

beforeEach(async () => {
  await resetGraph();
  await insertSource("src_dl", 78, "Dateline");
  await insertSource("src_48", 3719, "48 Hours");
  await insertSource("src_mam", 64439, "Making a Murderer", { caseScope: "series" });
  await insertSource("src_films", -1, "Documentary films");
  await insertSource("src_disc", 999, "Some Discovered Show", { curated: false });
});

describe("loadLatest", () => {
  it("lists only curated episodic programs that have aired, newest first", async () => {
    await aired("dl_new", "src_dl", "2026-01-23");
    await aired("h_old", "src_48", "2026-01-10");
    await aired("dl_future", "src_dl", "2026-02-01");
    await aired("mam_1", "src_mam", "2026-01-24");
    await insertItem("film", "src_films", "A film", { released: "2026-01-24", kind: "film" });
    await aired("disc_1", "src_disc", "2026-01-24");

    const page = await loadLatest(d, { now: NOW });
    expect(page.rows.map((r) => r.mediaId)).toEqual(["dl_new", "h_old"]);
    expect(page.nextUntil).toBeNull();

    expect((await loadFeedSources(d)).map((s) => s.name).sort()).toEqual(["48 Hours", "Dateline"]);
  });

  it("filters to one program, keeping coverage from every program", async () => {
    await insertCase("k", "Murder of Leslie Preer");
    await aired("h_2019", "src_48", "2019-02-01");
    await aired("dl_new", "src_dl", "2026-01-23");
    await link("h_2019", "k");
    await link("dl_new", "k");

    const page = await loadLatest(d, { now: NOW, sourceId: "src_dl" });
    expect(page.rows.map((r) => r.mediaId)).toEqual(["dl_new"]);
    const [c] = page.rows[0].cases;
    expect(c.coverage.status).toBe("before");
    expect(c.coverage.otherPrograms.map((p) => p.name)).toEqual(["48 Hours"]);
  });

  it("badges first-time, same-program and other-program coverage from confirmed links only", async () => {
    await insertCase("k", "Murder of Leslie Preer");
    await insertCase("fresh", "A new case");
    await aired("dl_2016", "src_dl", "2016-03-01");
    await aired("h_2021", "src_48", "2021-02-06");
    await aired("h_prop", "src_48", "2022-01-01");
    await aired("h_rej", "src_48", "2023-01-01");
    await aired("mam_1", "src_mam", "2015-12-18");
    await aired("dl_new", "src_dl", "2026-01-23");
    await aired("dl_first", "src_dl", "2026-01-23");
    for (const m of ["dl_2016", "h_2021", "mam_1", "dl_new"]) await link(m, "k");
    await link("h_prop", "k", "proposed");
    await link("h_rej", "k", "rejected");
    await link("dl_first", "fresh");

    const { rows } = await loadLatest(d, { now: NOW, until: "2026-01-23" });
    const row = rows.find((r) => r.mediaId === "dl_new")!;
    const cov = row.cases[0].coverage;
    expect(cov.status).toBe("before");
    expect(cov.sameProgram.map((p) => [p.name, p.years])).toEqual([["Dateline", [2016]]]);
    expect(cov.otherPrograms.map((p) => p.name)).toEqual(["48 Hours", "Making a Murderer"]);
    expect(cov.prior.map((p) => p.mediaId)).toEqual(["h_2021", "dl_2016", "mam_1"]);

    expect(rows.find((r) => r.mediaId === "dl_first")!.cases[0].coverage.status).toBe("first");
  });

  it("marks unconfirmed matches, unmatched episodes and merged-away cases", async () => {
    await insertCase("live", "Live case");
    await insertCase("gone", "Merged away", [], "live");
    await aired("p", "src_dl", "2026-01-20");
    await aired("pending", "src_dl", "2026-01-20", "pending");
    await aired("failed", "src_dl", "2026-01-20", "failed");
    await aired("orphan", "src_dl", "2026-01-20");
    await link("p", "live", "proposed");
    await link("orphan", "gone");

    const { rows } = await loadLatest(d, { now: NOW });
    const by = Object.fromEntries(rows.map((r) => [r.mediaId, r]));
    expect(by.p.state).toBe("linked");
    expect(by.p.cases[0].proposed).toBe(true);
    expect(by.pending.state).toBe("pending");
    expect(by.failed.state).toBe("failed");
    expect(by.orphan.state).toBe("unlinked");
  });

  it("shows a re-listed rerun with its original's case, as the same program before", async () => {
    await insertCase("k", "A case");
    await aired("orig", "src_dl", "2019-06-01");
    await aired("rerun", "src_dl", "2026-01-23");
    await exec(`UPDATE media_items SET duplicate_of = 'orig' WHERE id = 'rerun'`);
    await link("orig", "k");

    const { rows } = await loadLatest(d, { now: NOW });
    const rerun = rows.find((r) => r.mediaId === "rerun")!;
    expect(rerun.repeatOf).toBe("2019-06-01");
    expect(rerun.cases[0].coverage.sameProgram.map((p) => p.name)).toEqual(["Dateline"]);
  });

  it("pages without splitting a day", async () => {
    await aired("a1", "src_dl", "2026-01-23");
    await aired("b1", "src_dl", "2026-01-20");
    await aired("b2", "src_48", "2026-01-20");
    await aired("c1", "src_dl", "2026-01-13");

    const first = await loadLatest(d, { now: NOW, limit: 2 });
    expect(first.rows.map((r) => r.mediaId)).toEqual(["a1"]);
    expect(first.nextUntil).toBe("2026-01-20");

    const second = await loadLatest(d, { now: NOW, limit: 2, until: first.nextUntil! });
    expect(second.rows.map((r) => r.mediaId).sort()).toEqual(["b1", "b2"]);
    expect(second.nextUntil).toBe("2026-01-13");

    // A single day bigger than the page comes whole.
    const big = await loadLatest(d, { now: NOW, limit: 1, until: "2026-01-20" });
    expect(big.rows.map((r) => r.mediaId).sort()).toEqual(["b1", "b2"]);
    expect(big.nextUntil).toBe("2026-01-19");
  });
});

describe("loadCasePage", () => {
  it("lists every non-rejected telling and follows merges", async () => {
    await insertCase("k", "Murder of Leslie Preer");
    await insertCase("old", "Old id", [], "k");
    await aired("dl_2016", "src_dl", "2016-03-01");
    await aired("dl_new", "src_dl", "2026-01-23");
    await aired("h_rej", "src_48", "2023-01-01");
    await link("dl_2016", "k");
    await link("dl_new", "k");
    await link("h_rej", "k", "rejected");

    expect(await resolveCaseId(d, "old")).toBe("k");
    expect(await loadCasePage(d, "old")).toBeNull();
    const page = (await loadCasePage(d, "k"))!;
    expect(page.overview.entries.map((e) => [e.tellings[0].mediaId, e.note])).toEqual([
      ["dl_new", "revisit"],
      ["dl_2016", "first"],
    ]);
  });
});

describe("searchCoverage", () => {
  it("finds cases and episodes, each with its coverage", async () => {
    await insertCase("k", "Murder of Leslie Preer");
    await insertItem("dl_2016", "src_dl", "The Preer Case", {
      released: "2016-03-01",
      status: "extracted",
    });
    await insertItem("h_2021", "src_48", "Leslie's Last Day", {
      released: "2021-02-06",
      overview: "Leslie Preer vanished from Chevy Chase.",
      status: "extracted",
    });
    await link("dl_2016", "k");
    await link("h_2021", "k");

    const res = await searchCoverage(d, "preer");
    expect(res.cases).toEqual([
      expect.objectContaining({
        id: "k",
        tellings: 2,
        programs: expect.arrayContaining(["Dateline", "48 Hours"]),
        firstDate: "2016-03-01",
        lastDate: "2021-02-06",
      }),
    ]);
    const h = res.episodes.find((e) => e.mediaId === "h_2021")!;
    expect(h.caseId).toBe("k");
    expect(h.coverage?.status).toBe("before");
    expect(h.coverage?.otherPrograms.map((p) => p.name)).toEqual(["Dateline"]);
    expect(res.episodes.find((e) => e.mediaId === "dl_2016")!.coverage?.status).toBe("first");
  });

  it("returns nothing for a query that is only punctuation", async () => {
    expect(await searchCoverage(d, '"*')).toEqual({ cases: [], episodes: [] });
  });
});
