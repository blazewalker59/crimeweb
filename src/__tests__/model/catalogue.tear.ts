/**
 * Model test: the case graph's merge / undo and its FTS5 search index, on a
 * real D1 (Miniflare's, the same SQLite build workerd runs in production) with
 * the ./drizzle migrations applied, including the external-content FTS tables
 * and their triggers.
 *
 * The integration suite pins single scenarios. This drives sequences of
 * upserts, links, merges and undos, two at a time where the app can overlap
 * them (two tabs on the Fix page), and checks after every step that:
 *
 * - `fts-in-step`: FTS5's own integrity check agrees with the content table,
 *   and every live case is found by the app's search under its own title,
 *   while merged-away cases never are;
 * - `no-orphan-merge`: every `merged_into` points at a case that exists, and
 *   `resolveCaseId` takes every case to a live one;
 * - `coverage-on-live`: no Coverage is parked on a merged-away case, and no
 *   link is ever lost.
 *
 * Planted bug (`--plant-bug`): the test database is built without the
 * `cases_fts_au` trigger, so a retitled case drops out of search.
 *
 * Run: bun run test:model (seeds 1..2, 15 runs each: the PR budget), or
 *   tear test src/__tests__/model/catalogue.tear.ts --runs 200
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/d1";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { declareExtraProcesses } from "@anomaly/tear/host";
import { assert, choice, host, knownBug, test } from "@anomaly/tear/mbt";
import type { Choice } from "@anomaly/tear/mbt";
import type { Db } from "@/server/coverage-data";
import * as schema from "@/db/schema";
import { resolveCaseId, searchCoverage } from "@/server/coverage-data";
import { mergeInto, recentMerges, undoMerge } from "@/server/merge-data";

const BUG = "fts-update-trigger-missing";
const IDS = ["c1", "c2", "c3", "c4"] as const;
/** Distinct words per title, so a search for one title can't match another. */
const TITLES = [
  "Murder of Leslie Preer",
  "Chevy Chase killing",
  "Staircase death",
  "Ripley lake disappearance",
] as const;
const BASE_MS = Date.parse("2026-12-06T06:00:00Z");

type Act =
  | { op: "upsert"; caseId: string; title: string }
  | { op: "link"; caseId: string }
  | { op: "merge"; loser: string; survivor: string }
  | { op: "undo"; auditId: string };

type Reply = { ok: true; detail?: unknown } | { ok: false; error: string };

interface Snap {
  cases: Array<{ id: string; title: string; mergedInto: string | null }>;
  /** Audit ids of merges still in effect (the Undo list). */
  merges: Array<string>;
  /** null when FTS5's integrity check passes, else its error. */
  ftsIntegrity: string | null;
  /** For each case: is it among the hits when searching its own title? */
  foundByTitle: Record<string, boolean>;
  /** For each case: what `resolveCaseId` returns. */
  resolved: Record<string, string | null>;
  /** Coverage rows by the case they sit on. */
  coverage: Array<{ id: string; caseId: string }>;
}

// ── One real D1 for the whole run, reset per trial ───────────────────────────

const MIGRATIONS_DIR = join(import.meta.dirname, "../../../drizzle");
const migrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) =>
    readFileSync(join(MIGRATIONS_DIR, f), "utf8")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter((s) => s.replace(/--.*$/gm, "").trim().length > 0),
  );

// Each host process runs one workerd for its D1, so --jobs counts it.
declareExtraProcesses(1);

let miniflare: Miniflare | undefined;
let migrated: Promise<D1Database> | undefined;

/** The run's D1, migrated once. Trials reset its rows, not its schema. */
function database(): Promise<D1Database> {
  migrated ??= (async () => {
    miniflare = new Miniflare(
      convertV4MiniflareOptions({
        workers: [
          {
            name: "model",
            modules: true,
            script: "export default { fetch() { return new Response(null, { status: 404 }) } }",
            compatibilityDate: "2025-01-04",
            compatibilityFlags: ["nodejs_compat"],
            d1Databases: { DB: "crimeweb-model" },
          },
        ],
      } as Parameters<typeof convertV4MiniflareOptions>[0]),
    );
    const raw = (await miniflare.getD1Database("DB")) as unknown as D1Database;
    for (const statements of migrations) await raw.batch(statements.map((s) => raw.prepare(s)));
    return raw;
  })();
  return migrated;
}
process.on("beforeExit", () => void miniflare?.dispose());

/** The FTS update trigger, as migration 0001 creates it. */
const casesFtsUpdateTrigger = migrations
  .flat()
  .find((s) => s.includes("CREATE TRIGGER `cases_fts_au`"))!;

/**
 * Empty the graph and rebuild the case index, then put the update trigger
 * back, or (planted bug) leave it out.
 */
async function resetGraph(raw: D1Database, bug: boolean): Promise<void> {
  await raw.batch([
    ...["graph_audit", "coverage", "case_people", "media_items", "cases", "sources", "user"].map(
      (t) => raw.prepare(`DELETE FROM ${t}`),
    ),
    raw.prepare(`INSERT INTO cases_fts(cases_fts) VALUES ('rebuild')`),
    raw.prepare(`INSERT INTO media_fts(media_fts) VALUES ('rebuild')`),
    raw.prepare("DROP TRIGGER IF EXISTS `cases_fts_au`"),
    ...(bug ? [] : [raw.prepare(casesFtsUpdateTrigger)]),
    raw.prepare(
      `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
       VALUES ('ed', 'Editor', 'ed@example.test', 0, 0, 0)`,
    ),
    raw.prepare(
      `INSERT INTO sources (id, tmdb_id, name, kind, is_curated, created_at, case_scope)
       VALUES ('src_dl', 78, 'Dateline', 'network', 1, 0, 'episode')`,
    ),
  ]);
}

// ── The host: real app functions over that D1 ────────────────────────────────

interface App {
  raw: D1Database;
  d: Db;
  /** Deterministic clock: each act takes the next millisecond. */
  tick: number;
  linked: number;
}

const graph = host<App, Act, Reply, Snap>({
  async open(ctx) {
    const raw = await database();
    await resetGraph(raw, ctx.bug === BUG);
    return { raw, d: drizzle(raw, { schema }), tick: 0, linked: 0 };
  },

  async act(app, a): Promise<Reply> {
    const now = new Date(BASE_MS + 1000 * ++app.tick);
    try {
      switch (a.op) {
        case "upsert":
          // What extraction does when it mints or retitles a Case.
          await app.raw
            .prepare(
              `INSERT INTO cases (id, display_title, is_provisional, created_at, updated_at)
               VALUES (?1, ?2, 1, ?3, ?3)
               ON CONFLICT(id) DO UPDATE SET display_title = excluded.display_title`,
            )
            .bind(a.caseId, a.title, Math.floor(now.getTime() / 1000))
            .run();
          return { ok: true };
        case "link": {
          // What extraction does when it links a Telling to a Case: follow
          // the merge chain to the live case first (extract.ts `liveCase`).
          const caseId = await resolveCaseId(app.d, a.caseId);
          if (caseId === null) return { ok: false, error: "no live case" };
          const n = ++app.linked;
          await app.raw.batch([
            app.raw
              .prepare(
                `INSERT INTO media_items (id, source_id, tmdb_id, kind, title, extraction_status, ingested_at)
                 VALUES (?1, 'src_dl', ?2, 'episode', ?3, 'extracted', 0)`,
              )
              .bind(`m${n}`, n, `Episode ${n}`),
            app.raw
              .prepare(
                `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
                 VALUES (?1, ?2, ?3, 0.9, 'llm', 'confirmed', 0)`,
              )
              .bind(`cov_m${n}`, `m${n}`, caseId),
          ]);
          return { ok: true, detail: { coverageId: `cov_m${n}`, caseId } };
        }
        case "merge":
          return { ok: true, detail: await mergeInto(app.d, "ed", a.loser, a.survivor, now) };
        case "undo":
          await undoMerge(app.d, "ed", a.auditId, now);
          return { ok: true };
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  },

  async observe(app): Promise<Snap> {
    const cases = (
      await app.raw
        .prepare(
          `SELECT id, display_title AS title, merged_into AS mergedInto FROM cases ORDER BY id`,
        )
        .all<Snap["cases"][number]>()
    ).results;
    // Reads only, so they can go to D1 together.
    const [ftsIntegrity, perCase, coverage, merges] = await Promise.all([
      app.raw
        .prepare(`INSERT INTO cases_fts(cases_fts, rank) VALUES ('integrity-check', 1)`)
        .run()
        .then(
          () => null,
          (err: unknown) => (err instanceof Error ? err.message : String(err)),
        ),
      Promise.all(
        cases.map(async (c) => {
          const [hits, resolved] = await Promise.all([
            searchCoverage(app.d, c.title),
            resolveCaseId(app.d, c.id),
          ]);
          return [c.id, hits.cases.some((h) => h.id === c.id), resolved] as const;
        }),
      ),
      app.raw
        .prepare(`SELECT id, case_id AS caseId FROM coverage ORDER BY id`)
        .all<Snap["coverage"][number]>()
        .then((r) => r.results),
      recentMerges(app.d, 50).then((list) => list.map((m) => m.auditId)),
    ]);
    return {
      cases,
      merges,
      ftsIntegrity,
      foundByTitle: Object.fromEntries(perCase.map(([id, found]) => [id, found])),
      resolved: Object.fromEntries(perCase.map(([id, , r]) => [id, r])),
      coverage,
    };
  },
});

// ── The test ─────────────────────────────────────────────────────────────────

interface State {
  /** Successful links: Coverage must never be lost. */
  links: number;
  /** Links and merges that succeeded, by step, to recognise the #56 race. */
  linked: Array<{ step: number; coverageId: string; caseId: string }>;
  merged: Array<{ step: number; loser: string; survivor: string }>;
}

export default test<Act, State, { graph: typeof graph }>({
  id: "catalogue-merge-fts",
  maxSteps: 8,
  concurrency: 2,
  bug: BUG,
  hosts: { graph },
  state: () => ({ links: 0, linked: [], merged: [] }),

  choices(w): Array<Choice<Act>> {
    const snap = w.snapshots.graph;
    const existing = snap.cases.map((c) => c.id);
    const out: Array<Choice<Act>> = [];
    for (const [i, caseId] of IDS.entries()) {
      out.push(
        choice<Act>({ op: "upsert", caseId, title: TITLES[i] }, existing.includes(caseId) ? 1 : 3),
      );
      // A retitle reuses another case's words, so search has to follow the update.
      out.push(choice<Act>({ op: "upsert", caseId, title: TITLES[(i + 1) % TITLES.length] }));
    }
    for (const caseId of existing) out.push(choice<Act>({ op: "link", caseId }));
    for (const loser of existing) {
      for (const survivor of existing) {
        if (loser !== survivor) out.push(choice<Act>({ op: "merge", loser, survivor }, 2));
      }
    }
    for (const auditId of snap.merges) out.push(choice<Act>({ op: "undo", auditId }, 2));
    return out;
  },

  act(w, a) {
    w.hosts.graph.send(a);
  },

  reply(w, sent, reply) {
    const r = reply as Reply;
    if (!r.ok) return;
    if (sent.action.op === "link") {
      w.state.links += 1;
      const d = r.detail as { coverageId: string; caseId: string };
      w.state.linked.push({ step: w.step, ...d });
    }
    if (sent.action.op === "merge")
      w.state.merged.push({
        step: w.step,
        loser: sent.action.loser,
        survivor: sent.action.survivor,
      });
  },

  check(w) {
    const s = w.snapshots.graph;
    const byId = new Map(s.cases.map((c) => [c.id, c]));
    const live = (id: string | null) => id !== null && byId.get(id)?.mergedInto === null;

    assert(s.ftsIntegrity === null, "fts-in-step", `integrity-check: ${s.ftsIntegrity}`);
    for (const c of s.cases) {
      const shouldFind = c.mergedInto === null;
      assert(
        s.foundByTitle[c.id] === shouldFind,
        "fts-in-step",
        `${c.id} "${c.title}" ${shouldFind ? "is live but not found" : "is merged away but found"} by search`,
      );
    }

    // Known bug, issue #55: mergeInto checks both cases are live, then
    // writes, so two merges that share a case in one round can both pass the
    // check and leave a cycle, or move Coverage onto a case being merged
    // away. End the trial quietly when that happened and broke the graph.
    const mergeRace = w.state.merged.some((a, i) =>
      w.state.merged.some(
        (b, j) =>
          i < j &&
          a.step === b.step &&
          [a.loser, a.survivor].some((id) => id === b.loser || id === b.survivor),
      ),
    );
    const broken =
      s.cases.some((c) => !live(s.resolved[c.id])) || s.coverage.some((c) => !live(c.caseId));
    if (mergeRace && broken) knownBug("merge-race", { issue: "blazewalker59/crimeweb#55" });

    for (const c of s.cases) {
      assert(
        c.mergedInto === null || byId.has(c.mergedInto),
        "no-orphan-merge",
        `${c.id} is merged into ${c.mergedInto}, which does not exist`,
      );
      assert(
        live(s.resolved[c.id]),
        "no-orphan-merge",
        `${c.id} resolves to ${s.resolved[c.id]}, which is not a live case`,
      );
    }

    assert(
      s.coverage.length === w.state.links,
      "coverage-on-live",
      `${w.state.links} links made, ${s.coverage.length} coverage rows`,
    );
    for (const cov of s.coverage) {
      // Known bug, issue #56: a link that resolved its case just before a
      // merge of that case, in the same round, lands on the merged-away case.
      const raced = w.state.linked.some(
        (l) =>
          l.coverageId === cov.id &&
          w.state.merged.some((m) => m.step === l.step && m.loser === l.caseId),
      );
      if (raced && !live(cov.caseId)) {
        knownBug("link-merge-race", { issue: "blazewalker59/crimeweb#56" });
      }
      assert(
        live(cov.caseId),
        "coverage-on-live",
        `${cov.id} sits on ${cov.caseId}, which is merged away`,
      );
    }
  },
});
