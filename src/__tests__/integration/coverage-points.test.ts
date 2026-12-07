import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import {
  loadCaseMeta,
  loadCoveragePoints,
  loadDossier,
  resolveCaseId,
} from "@/server/coverage-points";
import { convergencesSince } from "@/lib/convergence";

/**
 * The briefing's and dossier's row selection, against real D1.
 *
 * Which Coverage counts toward a Convergence is decided in SQL — confirmed
 * only, live Cases only, dated only, no within-source duplicates — so that is
 * what these pin down.
 */

const d = drizzle(env.DB, { schema });
const ts = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 1000);
const now = () => Math.floor(Date.now() / 1000);

async function source(id: string, name: string) {
  await env.DB.prepare(
    `INSERT INTO sources (id, tmdb_id, name, kind, is_curated, created_at)
     VALUES (?, ?, ?, 'network', 1, ?) ON CONFLICT DO NOTHING`,
  )
    .bind(id, Math.floor(Math.random() * 1e9), name, now())
    .run();
}

async function kase(id: string, title: string, mergedInto: string | null = null) {
  await env.DB.prepare(
    `INSERT INTO cases (id, display_title, location, occurred_year, is_provisional,
       enrichment_status, source_count_90d, merged_into, created_at, updated_at)
     VALUES (?, ?, 'Somewhere', 1989, 0, 'none', 0, ?, ?, ?)`,
  )
    .bind(id, title, mergedInto, now(), now())
    .run();
}

async function covered(
  caseId: string,
  mediaId: string,
  sourceId: string,
  released: string | null,
  status: "confirmed" | "proposed" | "rejected" = "confirmed",
  duplicateOf: string | null = null,
) {
  await env.DB.prepare(
    `INSERT INTO media_items (id, source_id, tmdb_id, kind, title, released_at,
       duplicate_of, extraction_status, ingested_at)
     VALUES (?, ?, ?, 'episode', ?, ?, ?, 'extracted', ?)`,
  )
    .bind(
      mediaId,
      sourceId,
      Math.floor(Math.random() * 1e9),
      `Episode ${mediaId}`,
      released ? ts(released) : null,
      duplicateOf,
      now(),
    )
    .run();
  await env.DB.prepare(
    `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
     VALUES (?, ?, ?, 0.9, 'llm', ?, ?)`,
  )
    .bind(`cov_${mediaId}`, mediaId, caseId, status, now())
    .run();
}

beforeEach(async () => {
  for (const t of ["coverage", "case_people", "media_items", "cases", "sources"]) {
    await env.DB.prepare(`DELETE FROM ${t}`).run();
  }
  await source("src_dl", "Dateline");
  await source("src_20", "20/20");
  await source("src_48", "48 Hours");
});

describe("loadCoveragePoints", () => {
  it("returns confirmed, dated coverage as ISO dates", async () => {
    await kase("c1", "Menendez");
    await covered("c1", "m1", "src_dl", "2024-11-08");
    await covered("c1", "m2", "src_20", "2024-10-18");

    const points = await loadCoveragePoints(d);
    expect(points.map((p) => [p.sourceName, p.releasedAt]).sort()).toEqual([
      ["20/20", "2024-10-18"],
      ["Dateline", "2024-11-08"],
    ]);
    // And the pure layer sees one Convergence, led by 20/20.
    const [conv] = convergencesSince(points, null);
    expect(conv.wave.arrivals.map((a) => [a.sourceName, a.lagDays])).toEqual([
      ["20/20", 0],
      ["Dateline", 21],
    ]);
  });

  it("excludes proposed and rejected links — a guess must not make a Convergence", async () => {
    await kase("c1", "Krug");
    await covered("c1", "m1", "src_48", "2025-11-15");
    await covered("c1", "m2", "src_20", "2025-09-26", "proposed");
    await covered("c1", "m3", "src_dl", "2025-10-01", "rejected");

    const points = await loadCoveragePoints(d);
    expect(points.map((p) => p.mediaId)).toEqual(["m1"]);
    expect(convergencesSince(points, null)).toHaveLength(0);
  });

  it("excludes merged-away cases, undated items and within-source duplicates", async () => {
    await kase("live", "Live");
    await kase("gone", "Gone", "live");
    await covered("live", "m1", "src_dl", "2025-01-01");
    await covered("gone", "m2", "src_20", "2025-01-05");
    await covered("live", "m3", "src_20", null);
    await covered("live", "m4", "src_dl", "2025-01-02", "confirmed", "m1");

    expect((await loadCoveragePoints(d)).map((p) => p.mediaId)).toEqual(["m1"]);
  });

  it("filters to one case", async () => {
    await kase("a", "A");
    await kase("b", "B");
    await covered("a", "m1", "src_dl", "2025-01-01");
    await covered("b", "m2", "src_dl", "2025-01-01");
    expect((await loadCoveragePoints(d, "b")).map((p) => p.caseId)).toEqual(["b"]);
  });
});

describe("loadCaseMeta", () => {
  it("maps ids to case metadata and tolerates an empty list", async () => {
    await kase("a", "A");
    const meta = await loadCaseMeta(d, ["a"]);
    expect(meta.get("a")).toMatchObject({ displayTitle: "A", occurredYear: 1989 });
    expect((await loadCaseMeta(d, [])).size).toBe(0);
  });
});

describe("dossier", () => {
  it("follows a merge to the survivor", async () => {
    await kase("survivor", "Survivor");
    await kase("loser", "Loser", "survivor");
    expect(await resolveCaseId(d, "loser")).toBe("survivor");
    expect(await resolveCaseId(d, "survivor")).toBe("survivor");
    expect(await resolveCaseId(d, "nope")).toBeNull();
  });

  it("refuses to load a merged-away case directly", async () => {
    await kase("survivor", "Survivor");
    await kase("loser", "Loser", "survivor");
    expect(await loadDossier(d, "loser")).toBeNull();
  });

  it("lists proposed links but never rejected ones, newest first", async () => {
    await kase("c", "Case");
    await env.DB.prepare(
      `INSERT INTO case_people (id, case_id, name, role, provenance)
       VALUES ('p1', 'c', 'Jane Doe', 'victim', 'llm')`,
    ).run();
    await covered("c", "m1", "src_dl", "2025-01-01");
    await covered("c", "m2", "src_20", "2025-02-01", "proposed");
    await covered("c", "m3", "src_48", "2025-03-01", "rejected");

    const dossier = await loadDossier(d, "c");
    expect(dossier?.people).toEqual([{ name: "Jane Doe", role: "victim" }]);
    expect(dossier?.coverage.map((c) => [c.mediaId, c.status])).toEqual([
      ["m2", "proposed"],
      ["m1", "confirmed"],
    ]);
  });
});
