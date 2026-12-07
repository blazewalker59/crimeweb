import { env } from "cloudflare:test";

/** Shared helpers for the ingest integration tests (real D1, fake TMDb). */

export const NOW = new Date("2026-12-06T06:00:00Z");
export const nowSec = () => Math.floor(NOW.getTime() / 1000);

export async function resetGraph() {
  for (const t of ["graph_audit", "coverage", "case_people", "media_items", "cases", "sources"]) {
    await env.DB.prepare(`DELETE FROM ${t}`).run();
  }
}

export async function count(sql: string, ...binds: Array<unknown>): Promise<number> {
  const row = await env.DB.prepare(sql)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function rows<T>(sql: string, ...binds: Array<unknown>): Promise<Array<T>> {
  const res = await env.DB.prepare(sql)
    .bind(...binds)
    .all<T>();
  return res.results;
}

export async function insertSource(
  id: string,
  tmdbId: number,
  name: string,
  opts: { caseScope?: string; overview?: string | null; curated?: boolean } = {},
) {
  await env.DB.prepare(
    `INSERT INTO sources (id, tmdb_id, name, kind, is_curated, created_at, case_scope, overview)
     VALUES (?, ?, ?, 'network', ?, ?, ?, ?)`,
  )
    .bind(
      id,
      tmdbId,
      name,
      opts.curated === false ? 0 : 1,
      nowSec(),
      opts.caseScope ?? "episode",
      opts.overview ?? null,
    )
    .run();
}

export async function insertItem(
  id: string,
  sourceId: string,
  title: string,
  opts: {
    overview?: string | null;
    season?: number | null;
    episode?: number | null;
    released?: string;
    kind?: "episode" | "film";
    status?: string;
  } = {},
) {
  await env.DB.prepare(
    `INSERT INTO media_items (id, source_id, tmdb_id, kind, title, overview, released_at,
       season_number, episode_number, extraction_status, ingested_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      sourceId,
      Math.floor(Math.random() * 1e9),
      opts.kind ?? "episode",
      title,
      opts.overview ?? null,
      Math.floor(Date.parse(`${opts.released ?? "2024-01-01"}T00:00:00Z`) / 1000),
      opts.season ?? null,
      opts.episode ?? null,
      opts.status ?? "pending",
      nowSec(),
    )
    .run();
}

export async function insertCase(
  id: string,
  title: string,
  people: Array<[string, "victim" | "perpetrator"]> = [],
  mergedInto: string | null = null,
) {
  await env.DB.prepare(
    `INSERT INTO cases (id, display_title, is_provisional, enrichment_status, source_count_90d,
       merged_into, created_at, updated_at) VALUES (?, ?, 0, 'none', 0, ?, ?, ?)`,
  )
    .bind(id, title, mergedInto, nowSec(), nowSec())
    .run();
  for (const [i, [name, role]] of people.entries()) {
    await env.DB.prepare(
      `INSERT INTO case_people (id, case_id, name, role, provenance) VALUES (?, ?, ?, ?, 'import')`,
    )
      .bind(`cp_${id}_${i}`, id, name, role)
      .run();
  }
}

export async function exec(sql: string, ...binds: Array<unknown>) {
  await env.DB.prepare(sql)
    .bind(...binds)
    .run();
}
