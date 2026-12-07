import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import {
  follow,
  loadHeatOrder,
  loadReaderContext,
  loadShieldDefault,
  loadStoryInputs,
  markSeen,
  mediaExists,
  readerFor,
  setShieldDefault,
  setStoryShield,
  setWatched,
  unfollow,
} from "@/server/story-data";

/**
 * Following, watched state and the shield settings, against real D1 with the
 * 0002 migration applied — the same SQL production gets. Reader state is
 * private per user (ADR-0002), so isolation between users is pinned here.
 */

const d = drizzle(env.DB, { schema });
const now = () => Math.floor(Date.now() / 1000);

async function user(id: string) {
  await env.DB.prepare(
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, 0, ?, ?)`,
  )
    .bind(id, id, `${id}@example.test`, now(), now())
    .run();
}

async function kase(id: string, mergedInto: string | null = null) {
  await env.DB.prepare(
    `INSERT INTO cases (id, display_title, is_provisional, enrichment_status,
       source_count_90d, merged_into, created_at, updated_at)
     VALUES (?, ?, 0, 'none', 0, ?, ?, ?)`,
  )
    .bind(id, `Story ${id}`, mergedInto, now(), now())
    .run();
}

async function telling(
  caseId: string,
  mediaId: string,
  status: "confirmed" | "proposed" | "rejected" = "confirmed",
  duplicateOf: string | null = null,
) {
  await env.DB.prepare(
    `INSERT INTO media_items (id, source_id, tmdb_id, kind, title, overview, released_at,
       duplicate_of, extraction_status, ingested_at)
     VALUES (?, 'src_dl', ?, 'episode', ?, 'A synopsis.', ?, ?, 'extracted', ?)`,
  )
    .bind(mediaId, Math.floor(Math.random() * 1e9), `Ep ${mediaId}`, now(), duplicateOf, now())
    .run();
  await env.DB.prepare(
    `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
     VALUES (?, ?, ?, 0.9, 'llm', ?, ?)`,
  )
    .bind(`cov_${mediaId}`, mediaId, caseId, status, now())
    .run();
}

beforeEach(async () => {
  for (const t of [
    "user_story_settings",
    "user_settings",
    "watchlist",
    "user_media_state",
    "coverage",
    "case_people",
    "media_items",
    "cases",
    "sources",
    "user",
  ]) {
    await env.DB.prepare(`DELETE FROM ${t}`).run();
  }
  await env.DB.prepare(
    `INSERT INTO sources (id, tmdb_id, name, kind, is_curated, created_at)
     VALUES ('src_dl', 78, 'Dateline', 'network', 1, ?)`,
  )
    .bind(now())
    .run();
  await user("alice");
  await user("bob");
  await kase("c1");
  await telling("c1", "m1");
  await telling("c1", "m2");
});

describe("following", () => {
  it("follows idempotently, starting the 'new since' clock at the follow", async () => {
    await follow(d, "alice", "c1");
    await follow(d, "alice", "c1");
    const ctx = await loadReaderContext(d, "alice");
    expect(ctx.follows.size).toBe(1);
    const row = ctx.follows.get("c1")!;
    expect(row.lastSeenAt).not.toBeNull();
    expect(row.spoilerShield).toBeNull();
    expect(readerFor(ctx, "c1").following).not.toBeNull();
  });

  it("unfollows, and markSeen on an unfollowed story is a no-op", async () => {
    await follow(d, "alice", "c1");
    await unfollow(d, "alice", "c1");
    await markSeen(d, "alice", "c1");
    expect((await loadReaderContext(d, "alice")).follows.size).toBe(0);
  });

  it("keeps each reader's state private", async () => {
    await follow(d, "alice", "c1");
    await setWatched(d, "alice", "m1", true);
    const bob = await loadReaderContext(d, "bob");
    expect(bob.follows.size).toBe(0);
    expect(bob.watched.size).toBe(0);
  });

  it("cascades away with the user", async () => {
    await follow(d, "alice", "c1");
    await setWatched(d, "alice", "m1", true);
    await setShieldDefault(d, "alice", false);
    await env.DB.prepare(`DELETE FROM user WHERE id = 'alice'`).run();
    for (const t of ["watchlist", "user_media_state", "user_settings"]) {
      const row = await env.DB.prepare(`SELECT count(*) AS n FROM ${t}`).first<{ n: number }>();
      expect(row?.n).toBe(0);
    }
  });
});

describe("watched", () => {
  it("marks and unmarks, idempotently", async () => {
    await setWatched(d, "alice", "m1", true);
    await setWatched(d, "alice", "m1", true);
    expect([...(await loadReaderContext(d, "alice")).watched]).toEqual(["m1"]);
    await setWatched(d, "alice", "m1", false);
    expect((await loadReaderContext(d, "alice")).watched.size).toBe(0);
  });

  it("knows which media exist", async () => {
    expect(await mediaExists(d, "m1")).toBe(true);
    expect(await mediaExists(d, "nope")).toBe(false);
  });
});

describe("the spoiler shield settings", () => {
  it("defaults to on, and saves the user's own setting with an upsert", async () => {
    expect(await loadShieldDefault(d, "alice")).toBe(true);
    await setShieldDefault(d, "alice", false);
    await setShieldDefault(d, "alice", false);
    expect(await loadShieldDefault(d, "alice")).toBe(false);
    expect(await loadShieldDefault(d, "bob")).toBe(true);
  });

  it("saves a per-story setting on a story the reader doesn't follow, and keeps it", async () => {
    await setStoryShield(d, "alice", "c1", false);
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(false);
    // Following and unfollowing leave it alone.
    await follow(d, "alice", "c1");
    await unfollow(d, "alice", "c1");
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(false);
    // Private to the reader.
    expect(readerFor(await loadReaderContext(d, "bob"), "c1").shield).toBe(true);
    // Back to inheriting the user's own setting.
    await setStoryShield(d, "alice", "c1", null);
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(true);
  });

  it("migration 0005 carries settings saved on the follow across", async () => {
    await follow(d, "alice", "c1");
    await follow(d, "bob", "c1");
    await env.DB.prepare(
      `UPDATE watchlist SET spoiler_shield = 0 WHERE user_id = 'alice' AND case_id = 'c1'`,
    ).run();
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0005_"))!;
    const copy = migration.queries.find((q) => q.includes("INSERT INTO `user_story_settings`"))!;
    await env.DB.prepare(copy).run();
    const copied = await env.DB.prepare(
      `SELECT user_id, case_id, spoiler_shield FROM user_story_settings`,
    ).all();
    expect(copied.results).toEqual([{ user_id: "alice", case_id: "c1", spoiler_shield: 0 }]);
  });

  it("still honours a setting saved on the follow before 0005, until it is replaced", async () => {
    await follow(d, "alice", "c1");
    await env.DB.prepare(
      `UPDATE watchlist SET spoiler_shield = 0 WHERE user_id = 'alice' AND case_id = 'c1'`,
    ).run();
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(false);
    await setStoryShield(d, "alice", "c1", true);
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(true);
    await setStoryShield(d, "alice", "c1", null);
    expect(readerFor(await loadReaderContext(d, "alice"), "c1").shield).toBe(true);
    const [row] = (
      await env.DB.prepare(`SELECT spoiler_shield FROM watchlist WHERE user_id = 'alice'`).all<{
        spoiler_shield: number | null;
      }>()
    ).results;
    expect(row.spoiler_shield).toBeNull();
  });

  it("resolves visit override, then story setting, then the user's own", async () => {
    await follow(d, "alice", "c1");
    await setShieldDefault(d, "alice", false);
    await setStoryShield(d, "alice", "c1", true);
    const ctx = await loadReaderContext(d, "alice");
    expect(readerFor(ctx, "c1").shield).toBe(true);
    expect(readerFor(ctx, "c1", false).shield).toBe(false);
    expect(readerFor(ctx, "other").shield).toBe(false);
  });
});

describe("loadStoryInputs", () => {
  it("loads live stories with non-rejected, non-duplicate tellings", async () => {
    await telling("c1", "m3", "proposed");
    await telling("c1", "m4", "rejected");
    await telling("c1", "m5", "confirmed", "m1");
    await kase("gone", "c1");
    await telling("gone", "m6");

    const all = await loadStoryInputs(d);
    expect([...all.keys()]).toEqual(["c1"]);
    expect(
      all
        .get("c1")!
        .tellings.map((t) => [t.mediaId, t.status])
        .sort(),
    ).toEqual([
      ["m1", "confirmed"],
      ["m2", "confirmed"],
      ["m3", "proposed"],
    ]);
    expect((await loadStoryInputs(d, [])).size).toBe(0);
  });
});

describe("loadHeatOrder", () => {
  it("ranks live stories by Heat, skipping merged-away ones", async () => {
    const recent = now() - 86400;
    await kase("hot");
    await kase("gone", "hot");
    await env.DB.prepare(
      `UPDATE cases SET last_coverage_at = ?, source_count_90d = 2 WHERE id = 'hot'`,
    )
      .bind(recent)
      .run();
    await env.DB.prepare(`UPDATE cases SET last_coverage_at = ? WHERE id = 'c1'`)
      .bind(recent - 200 * 86400)
      .run();
    expect(await loadHeatOrder(d)).toEqual(["hot", "c1"]);
  });
});
