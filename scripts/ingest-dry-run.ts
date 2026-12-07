/**
 * Dry run of the curated catalogue: what the next ingest WOULD pull in.
 *
 *   bun run ingest:dry-run            # offline: recorded TMDb data + local D1
 *   bun run ingest:dry-run --live     # re-read show details from TMDb first
 *   bun run ingest:dry-run --json     # machine-readable
 *
 * Writes nothing, anywhere. Offline mode needs no keys: it plans from
 * docs/research/curated-catalogue.verified.json (season/episode counts read
 * off TMDb on the verification date) and reads the LOCAL D1 for what is
 * already ingested and which Cases exist. `--live` needs TMDB_API_KEY (env or
 * .dev.vars) and spends one read-only TMDb request per curated show (~65) to
 * replace the recorded counts and report drift.
 *
 * Reports, per Source: case scope, how much of it the first walk takes, new
 * Tellings (Media Items) expected, model calls and TMDb calls that costs, and
 * which existing Cases it probably adds Tellings to. Those matches are a
 * lexical heuristic over title + overview against the Cases' people — the
 * real link is made by Workers AI at ingest and lands in /review if unsure.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CATALOGUE_VERSION,
  CURATED_FILMS,
  CURATED_SHOWS,
  DEFAULT_WINDOW_DAYS,
  FILMS_SOURCE,
  sourceIdFor,
} from "../src/server/ingest/catalogue";
import { seasonsToWalk } from "../src/server/ingest/classify";
import { TmdbBudget, TmdbClient } from "../src/server/ingest/tmdb";
import type { CuratedShow } from "../src/server/ingest/catalogue";

const ROOT = resolve(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));
const LIVE = args.has("--live");
const JSON_OUT = args.has("--json");

// Per-call Workers AI cost for @cf/meta/llama-4-scout-17b-16e-instruct
// (24,545 neurons/M input, 77,273/M output tokens; pricing page, 2026-12).
const NEURONS_PER_EPISODE_CALL = 15; // ~350 in, ~80 out
const NEURONS_PER_GROUP_CALL = 45; // ~1,500 in, ~80 out
const FREE_NEURONS_PER_DAY = 10_000;
const USD_PER_1K_NEURONS = 0.011;

interface VerifiedSeason {
  season: number;
  episodes: number;
  year: number | null;
}
interface VerifiedShow {
  tmdbId: number;
  title: string;
  overviewExcerpt: string;
  seasons: Array<VerifiedSeason>;
}
interface VerifiedFilm {
  tmdbId: number;
  title: string;
  overviewExcerpt: string;
}
const verified = JSON.parse(
  readFileSync(resolve(ROOT, "docs/research/curated-catalogue.verified.json"), "utf8"),
) as { verifiedOn: string; tv: Array<VerifiedShow>; movies: Array<VerifiedFilm> };

// ── Local D1 (read-only) ────────────────────────────────────────────────────

function d1<T>(sql: string): Array<T> {
  try {
    const out = execFileSync(
      "bunx",
      ["wrangler", "d1", "execute", "crimeweb-db", "--local", "--json", "--command", sql],
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const parsed = JSON.parse(out) as Array<{ results: Array<T> }>;
    return parsed[0]?.results ?? [];
  } catch {
    return [];
  }
}

const mediaBySource = new Map(
  d1<{ source_id: string; n: number }>(
    "SELECT source_id, count(*) AS n FROM media_items GROUP BY source_id",
  ).map((r) => [r.source_id, r.n]),
);
const filmIds = new Set(
  d1<{ tmdb_id: number }>("SELECT tmdb_id FROM media_items WHERE kind = 'film'").map(
    (r) => r.tmdb_id,
  ),
);
const people = d1<{ case_id: string; title: string; name: string }>(
  `SELECT c.id AS case_id, c.display_title AS title, cp.name AS name
   FROM case_people cp JOIN cases c ON c.id = cp.case_id WHERE c.merged_into IS NULL`,
);
const localDbFound = people.length > 0 || mediaBySource.size > 0;

// ── Heuristic matching against existing Cases ───────────────────────────────

// Surnames that are also everyday words ("Homicide Hunter" is not about
// Joanna Hunter). Surname-only matches skip these.
const COMMON_WORDS = new Set([
  "hunter",
  "cooper",
  "swift",
  "mills",
  "howard",
  "lawrence",
  "read",
  "king",
  "young",
  "black",
  "white",
  "brown",
  "green",
  "rossi",
  "brothers",
]);

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function matchCases(text: string): Array<string> {
  const hay = fold(text);
  const hits = new Map<string, string>();
  for (const p of people) {
    const name = fold(p.name);
    const tokens = name.split(/\s+/).filter(Boolean);
    const surnames = tokens.slice(1).filter((t) => t.length >= 5 && !COMMON_WORDS.has(t));
    const full = name.length > 0 && hay.includes(name);
    const surname = surnames.some((t) => new RegExp(`\\b${t}\\b`).test(hay));
    if (full || surname) {
      const prev = hits.get(p.case_id);
      if (!prev || full) hits.set(p.case_id, `${p.title}${full ? "" : " (surname)"}`);
    }
  }
  return [...hits.values()];
}

// ── Live mode ───────────────────────────────────────────────────────────────

function apiKey(): string | null {
  if (process.env.TMDB_API_KEY) return process.env.TMDB_API_KEY;
  const devVars = resolve(ROOT, ".dev.vars");
  if (!existsSync(devVars)) return null;
  const m = readFileSync(devVars, "utf8").match(/^TMDB_API_KEY=(.+)$/m);
  return m?.[1]?.trim() || null;
}

async function liveSeasons(): Promise<
  Map<number, { seasons: Array<VerifiedSeason>; title: string }>
> {
  const key = apiKey();
  if (!key) {
    console.error("--live needs TMDB_API_KEY (env or .dev.vars). Falling back to recorded data.");
    return new Map();
  }
  const tmdb = new TmdbClient(key, { budget: new TmdbBudget(CURATED_SHOWS.length + 5) });
  const out = new Map<number, { seasons: Array<VerifiedSeason>; title: string }>();
  for (const s of CURATED_SHOWS) {
    try {
      const d = await tmdb.showDetails(s.tmdbId);
      out.set(s.tmdbId, {
        title: d.name,
        seasons: (d.seasons ?? []).map((x) => ({
          season: x.season_number,
          episodes: x.episode_count ?? 0,
          year: x.air_date ? Number(x.air_date.slice(0, 4)) : null,
        })),
      });
    } catch (err) {
      console.error(
        `tv/${s.tmdbId} ${s.name}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return out;
}

// ── Plan ────────────────────────────────────────────────────────────────────

interface Row {
  source: string;
  tmdbId: number;
  scope: string;
  takes: string;
  expectedTellings: number;
  alreadyIngested: number;
  newTellings: number;
  modelCalls: number;
  tmdbCalls: number;
  matches: Array<string>;
  note?: string;
}

function planShow(s: CuratedShow, seasons: Array<VerifiedSeason> | null, overview: string): Row {
  const already = mediaBySource.get(sourceIdFor(s.tmdbId)) ?? 0;
  const matches = matchCases(`${s.name} ${overview}`);
  if (!seasons) {
    return {
      source: s.name,
      tmdbId: s.tmdbId,
      scope: s.caseScope,
      takes: "?",
      expectedTellings: 0,
      alreadyIngested: already,
      newTellings: 0,
      modelCalls: 0,
      tmdbCalls: 1,
      matches,
      note: "v1 show; no recorded counts (use --live)",
    };
  }
  const walk = seasonsToWalk(
    { caseScope: s.caseScope, backfill: s.backfill, walkedBefore: false },
    seasons.map((x) => x.season),
  );
  const cutoffYear =
    s.backfill === "all" || s.caseScope !== "episode"
      ? null
      : new Date(Date.now() - s.backfill * 86400_000).getUTCFullYear();
  const taken = seasons.filter(
    (x) => walk.includes(x.season) && (cutoffYear === null || (x.year ?? 0) >= cutoffYear),
  );
  const expected = taken.reduce((n, x) => n + x.episodes, 0);
  const fresh = Math.max(0, expected - already);
  const modelCalls =
    fresh === 0
      ? 0
      : s.caseScope === "episode"
        ? fresh
        : s.caseScope === "season"
          ? taken.length
          : 1;
  return {
    source: s.name,
    tmdbId: s.tmdbId,
    scope: s.caseScope,
    takes:
      s.backfill === "all" || s.caseScope !== "episode"
        ? `all ${walk.length} season(s)`
        : `${DEFAULT_WINDOW_DAYS}d window`,
    expectedTellings: expected,
    alreadyIngested: already,
    newTellings: fresh,
    modelCalls,
    tmdbCalls: 1 + walk.length,
    matches,
  };
}

async function main() {
  const live = LIVE ? await liveSeasons() : new Map();
  const rows: Array<Row> = [];
  const drift: Array<string> = [];

  for (const s of CURATED_SHOWS) {
    const rec = verified.tv.find((v) => v.tmdbId === s.tmdbId);
    const l = live.get(s.tmdbId);
    if (l && rec) {
      const was = rec.seasons.reduce((n, x) => n + x.episodes, 0);
      const now = l.seasons
        .filter((x: VerifiedSeason) => x.season > 0)
        .reduce((n: number, x: VerifiedSeason) => n + x.episodes, 0);
      if (was !== now) drift.push(`${s.name}: ${was} → ${now} episodes`);
      if (l.title !== s.name) drift.push(`${s.name}: TMDb title is now "${l.title}"`);
    }
    const seasons = l?.seasons ?? rec?.seasons ?? null;
    rows.push(planShow(s, seasons, rec?.overviewExcerpt ?? ""));
  }

  const films = CURATED_FILMS.map((f) => {
    const rec = verified.movies.find((v) => v.tmdbId === f.tmdbId);
    const fresh = filmIds.has(f.tmdbId) ? 0 : 1;
    return {
      source: `${FILMS_SOURCE.name}: ${f.title}`,
      tmdbId: f.tmdbId,
      scope: "episode",
      takes: "film",
      expectedTellings: 1,
      alreadyIngested: 1 - fresh,
      newTellings: fresh,
      modelCalls: fresh,
      tmdbCalls: fresh,
      matches: matchCases(`${f.title} ${rec?.overviewExcerpt ?? ""}`),
    } satisfies Row;
  });
  rows.push(...films);

  const totals = rows.reduce(
    (t, r) => ({
      newTellings: t.newTellings + r.newTellings,
      modelCalls: t.modelCalls + r.modelCalls,
      tmdbCalls: t.tmdbCalls + r.tmdbCalls,
      groupCalls: t.groupCalls + (r.scope !== "episode" ? r.modelCalls : 0),
    }),
    { newTellings: 0, modelCalls: 0, tmdbCalls: 0, groupCalls: 0 },
  );
  const neurons =
    (totals.modelCalls - totals.groupCalls) * NEURONS_PER_EPISODE_CALL +
    totals.groupCalls * NEURONS_PER_GROUP_CALL;
  const matched = rows.filter((r) => r.matches.length > 0);
  // The extraction budget is 60 calls per run; the daily run plus six
  // 4-hourly drains make seven runs a day.
  const drainDays = Math.max(1, Math.ceil(totals.modelCalls / (60 * 7)));
  // Spread over the drain, each day's share is billed only above the free tier.
  const perDay = neurons / drainDays;
  const estCostUsd =
    (Math.max(0, perDay - FREE_NEURONS_PER_DAY) * drainDays * USD_PER_1K_NEURONS) / 1000;

  const summary = {
    catalogueVersion: CATALOGUE_VERSION,
    data: LIVE && live.size > 0 ? "live TMDb" : `recorded ${verified.verifiedOn}`,
    localDb: localDbFound ? "found" : "empty or unavailable — every Telling counts as new",
    sources: CURATED_SHOWS.length,
    films: CURATED_FILMS.length,
    ...totals,
    drainDays,
    neurons,
    neuronsPerDay: Math.round(perDay),
    estCostUsd,
    refreshRunsForFirstWalk: Math.ceil(totals.tmdbCalls / 150),
    sourcesTouchingExistingCases: matched.length,
    drift,
  };

  if (JSON_OUT) {
    console.log(JSON.stringify({ summary, rows }, null, 2));
    return;
  }

  const pad = (s: string | number, n: number) => String(s).slice(0, n).padEnd(n);
  const lpad = (s: string | number, n: number) => String(s).padStart(n);
  console.log(`\nCrimeWeb curated catalogue v${CATALOGUE_VERSION} — dry run (${summary.data})`);
  console.log(`Local D1: ${summary.localDb}\n`);
  console.log(
    `${pad("Source", 52)} ${pad("scope", 7)} ${pad("takes", 16)} ${lpad("new", 4)} ${lpad("have", 5)} ${lpad("llm", 4)} ${lpad("tmdb", 4)}  existing Cases (heuristic)`,
  );
  for (const r of rows) {
    console.log(
      `${pad(r.source, 52)} ${pad(r.scope, 7)} ${pad(r.takes, 16)} ${lpad(r.newTellings, 4)} ${lpad(r.alreadyIngested, 5)} ${lpad(r.modelCalls, 4)} ${lpad(r.tmdbCalls, 4)}  ${r.matches.join("; ")}${r.note ? ` [${r.note}]` : ""}`,
    );
  }
  console.log(`
Totals
  new Tellings expected        ${totals.newTellings}
  Workers AI calls             ${totals.modelCalls} (${totals.groupCalls} whole-docuseries calls)
  drain time at 60 calls/run   ~${drainDays} day(s) (daily run + six 4-hourly drains)
  ≈ neurons, one-time          ${neurons.toLocaleString()} (~${Math.round(perDay).toLocaleString()}/day vs ${FREE_NEURONS_PER_DAY.toLocaleString()} free/day; est. $${estCostUsd.toFixed(2)})
  TMDb calls, first walk       ${totals.tmdbCalls} (~${summary.refreshRunsForFirstWalk} daily refresh runs at 150/run)
  Sources adding Tellings to existing Cases: ${matched.length}`);
  if (drift.length > 0) console.log(`\nDrift since verification:\n  ${drift.join("\n  ")}`);
  console.log();
}

await main();
