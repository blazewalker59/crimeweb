import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import {
  NOW,
  count,
  exec,
  insertCase,
  insertItem,
  insertSource,
  resetGraph,
  rows,
} from "./_ingest";
import type { AlertConfig } from "@/server/ingest/alerts";
import * as schema from "@/db/schema";
import { deliverAlerts, detectStoryEvents } from "@/server/ingest/alerts";
import {
  claimTestSlot,
  loadAlertSettings,
  loadStoryAlerts,
  saveAlertSettings,
  savePushSubscription,
  setStoryAlert,
} from "@/server/alerts-data";
import { follow } from "@/server/story-data";
import { b64urlEncode, generateVapidKeys } from "@/lib/web-push";

/**
 * "Tell me when" against real D1: detection from ingest diffs, fan-out,
 * batching, caps, quiet hours and idempotency. Hark and the push services
 * are faked; nothing leaves the test.
 */

const d = drizzle(env.DB, { schema });
const HARK = "https://hark.fyi/hooks/whk_SECRET_TOKEN";
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

let config: AlertConfig;

interface Call {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function fakeService(statuses: Array<number> = []) {
  const calls: Array<Call> = [];
  const fetcher = (url: string, init: RequestInit) => {
    calls.push({
      url,
      headers: init.headers as Record<string, string>,
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
    });
    const status = statuses.shift() ?? (url.startsWith("https://hark") ? 200 : 201);
    return Promise.resolve(new Response(status === 200 ? '{"ok":true}' : "nope", { status }));
  };
  return { calls, fetcher };
}

async function addUser(id: string, email = `${id}@example.test`) {
  await exec(
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
     VALUES (?, ?, ?, 0, unixepoch(), unixepoch())`,
    id,
    id,
    email,
  );
}

async function told(
  caseId: string,
  mediaId: string,
  source: string,
  released: string,
  overview = "A woman vanishes from her home.",
  opts: { still?: string } = {},
) {
  await insertItem(mediaId, source, `Episode ${mediaId}`, {
    overview,
    released,
    status: "extracted",
  });
  if (opts.still)
    await exec(`UPDATE media_items SET still_path = ? WHERE id = ?`, opts.still, mediaId);
  await exec(
    `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
     VALUES (?, ?, ?, 0.9, 'llm', 'confirmed', unixepoch())`,
    `cov_${mediaId}`,
    mediaId,
    caseId,
  );
}

/** A browser subscription with real keys, so encryption runs for real. */
async function subscribe(
  userId: string,
  endpoint = `https://fcm.googleapis.com/fcm/send/${userId}`,
) {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  await savePushSubscription(
    d,
    userId,
    {
      endpoint,
      keys: {
        p256dh: b64urlEncode(pub),
        auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))),
      },
    },
    "test",
    NOW,
  );
}

const run = async (when: Date, hark = fakeService(), push = fakeService()) => {
  const detected = await detectStoryEvents(d, when, config);
  const delivered = await deliverAlerts(d, when, config, {
    hark: hark.fetcher,
    push: push.fetcher,
  });
  return { detected, delivered, hark, push };
};

beforeEach(async () => {
  for (const t of [
    "alert_deliveries",
    "story_events",
    "story_alert_state",
    "hark_sends",
    "push_subscriptions",
    "user_story_settings",
    "user_settings",
    "watchlist",
    "user",
  ])
    await exec(`DELETE FROM ${t}`);
  await resetGraph();
  config = {
    baseUrl: "https://crimeweb.test",
    ownerEmail: "owner@example.test",
    vapid: { ...(await generateVapidKeys()), subject: "mailto:ops@example.test" },
    harkUrl: HARK,
  };
  await insertSource("src_dl", 78, "Dateline");
  await insertSource("src_2020", 2035, "20/20");
  await addUser("owner", "Owner@Example.test");
  await addUser("alice");
  // An existing Story, and the first run's snapshot of it.
  await insertCase("known", "Murder of Leslie Preer", [["Leslie Preer", "victim"]]);
  await exec(`UPDATE cases SET location = 'Chevy Chase, MD' WHERE id = 'known'`);
  await told("known", "mi_k1", "src_dl", "2025-10-17");
  expect((await detectStoryEvents(d, NOW, config)).initialised).toBe(true);
});

describe("detection", () => {
  it("takes a silent snapshot on the first run", async () => {
    expect(await count(`SELECT count(*) AS n FROM story_events`)).toBe(0);
    expect(await count(`SELECT count(*) AS n FROM story_alert_state`)).toBe(1);
  });

  it("announces a new Story to the owner on Hark, once, without spoilers", async () => {
    await insertCase("new1", "Disappearance of Karen Swift", [["Karen Swift", "victim"]]);
    await exec(`UPDATE cases SET location = 'Dyersburg, TN' WHERE id = 'new1'`);
    await told("new1", "mi_n1", "src_2020", "2026-12-01", "A woman goes missing.", {
      still: "/still.jpg",
    });
    const first = await run(NOW);
    expect(first.detected.events.new_story).toBe(1);
    expect(first.hark.calls).toHaveLength(1);
    const call = first.hark.calls[0];
    expect(call.url).toBe(HARK);
    expect(call.headers["Idempotency-Key"]).toBe("crimeweb-ev_story_new1");
    expect(call.body).toEqual({
      title: "CrimeWeb",
      project: "CrimeWeb",
      body: "New story: Disappearance of Karen Swift — Dyersburg, TN · first told by 20/20",
      summary: "New story: Disappearance of Karen Swift",
      url: "https://crimeweb.test/stories/new1",
      imageUrl: "https://image.tmdb.org/t/p/w500/still.jpg",
    });

    // Nothing changed: nothing more is sent.
    const again = await run(at(1));
    expect(again.detected.events.new_story).toBe(0);
    expect(again.hark.calls).toHaveLength(0);
  });

  it("withholds a still from a telling that reaches the accused, and sends the app mark instead", async () => {
    await insertCase("new1", "Murder of Ryan Cooper");
    await told("new1", "mi_n1", "src_dl", "2026-12-01", "Karina Cooper was arrested and charged.", {
      still: "/courtroom.jpg",
    });
    const { hark } = await run(NOW);
    expect((hark.calls[0].body as { imageUrl?: string }).imageUrl).toBe(
      "https://crimeweb.test/icon-512.png",
    );
  });

  it("only counts a Story once it has a confirmed telling", async () => {
    await insertCase("prop", "A Proposed Story");
    await insertItem("mi_p", "src_dl", "Maybe", { released: "2026-12-01", status: "extracted" });
    await exec(
      `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
       VALUES ('cov_p', 'mi_p', 'prop', 0.5, 'llm', 'proposed', unixepoch())`,
    );
    expect((await run(NOW)).detected.events.new_story).toBe(0);
    await exec(`UPDATE coverage SET status = 'confirmed' WHERE id = 'cov_p'`);
    expect((await run(at(1))).detected.events.new_story).toBe(1);
  });

  it("a Story minted twice alerts once, and merging it never re-alerts", async () => {
    // The same victim as the known Story: a duplicate for the merge queue.
    await insertCase("dupe", "Killing in Chevy Chase", [["Leslie Preer", "victim"]]);
    await told("dupe", "mi_d1", "src_2020", "2026-12-02");
    const first = await run(NOW);
    expect(first.detected.events.new_story).toBe(0);
    expect(first.detected.likelyDuplicates).toBe(1);

    // Merge: coverage moves to the survivor.
    await exec(`UPDATE coverage SET case_id = 'known' WHERE case_id = 'dupe'`);
    await exec(`UPDATE cases SET merged_into = 'known' WHERE id = 'dupe'`);
    await addUser("bob");
    await follow(d, "bob", "known");
    await subscribe("bob");
    const merged = await run(at(1));
    expect(merged.detected.events).toEqual({
      new_story: 0,
      new_chapter: 0,
      broke_wide: 0,
      ending: 0,
    });

    // And undoing it does not mint a "new" Story either.
    await exec(`UPDATE coverage SET case_id = 'dupe' WHERE id = 'cov_mi_d1'`);
    await exec(`UPDATE cases SET merged_into = NULL WHERE id = 'dupe'`);
    expect((await run(at(2))).detected.events.new_story).toBe(0);
  });
});

describe("Hark batching", () => {
  async function mint(n: number, released: string, prefix = "s") {
    for (let i = 0; i < n; i++) {
      // Names are matched without digits, so make them differ in letters.
      const name = `Victim ${prefix}${String.fromCharCode(97 + i)}`;
      await insertCase(`${prefix}${i}`, `Story ${prefix}${i}`, [[name, "victim"]]);
      await told(`${prefix}${i}`, `mi_${prefix}${i}`, "src_dl", released);
    }
  }

  it("a backfill of old tellings goes out as one digest, not one push per story", async () => {
    await mint(12, "2016-03-01");
    const { hark, delivered } = await run(NOW);
    expect(hark.calls).toHaveLength(1);
    const body = hark.calls[0].body as { body: string; summary: string; url: string };
    expect(body.summary).toBe("12 new stories today");
    expect(body.body).toMatch(/^12 new stories today: Story s0 · Story s1 .* … and 4 more$/);
    expect(body.url).toBe("https://crimeweb.test/stories");
    expect(delivered.harkDigests).toBe(1);
    expect(
      await count(`SELECT count(*) AS n FROM alert_deliveries WHERE status = 'digested'`),
    ).toBe(12);
  });

  it("sends at most three on their own per run, and rolls the rest into a digest", async () => {
    await mint(5, "2026-12-03");
    const { hark } = await run(NOW);
    expect(hark.calls.map((c) => (c.body as { summary: string }).summary)).toEqual([
      "New story: Story s0",
      "New story: Story s1",
      "New story: Story s2",
      "2 new stories today",
    ]);
  });

  it("keeps digests to two a day, six hours apart", async () => {
    await mint(3, "2015-01-01", "a");
    expect((await run(NOW)).hark.calls).toHaveLength(1);
    await mint(3, "2015-01-01", "b");
    expect((await run(at(2))).hark.calls).toHaveLength(0); // too soon
    expect((await run(at(7))).hark.calls).toHaveLength(1);
    await mint(3, "2015-01-01", "c");
    expect((await run(at(14))).hark.calls).toHaveLength(0); // two today already
    // A new UTC day.
    expect((await run(at(20))).hark.calls).toHaveLength(1);
  });

  it("digest-only mode never sends a story on its own", async () => {
    await saveAlertSettings(d, "owner", { digestOnly: true }, NOW);
    await mint(2, "2026-12-03");
    const { hark } = await run(NOW);
    expect(hark.calls).toHaveLength(1);
    expect((hark.calls[0].body as { summary: string }).summary).toBe("2 new stories today");
  });

  it("honours quiet hours, then sends when they end", async () => {
    // NOW is 06:00 UTC; quiet 22:00–07:00 in UTC.
    await saveAlertSettings(
      d,
      "owner",
      { quietStart: "22:00", quietEnd: "07:00", timeZone: "UTC" },
      NOW,
    );
    await mint(1, "2026-12-03");
    const quiet = await run(NOW);
    expect(quiet.hark.calls).toHaveLength(0);
    expect(quiet.delivered.deferred).toBe(1);
    expect((await run(at(1.5))).hark.calls).toHaveLength(1);
  });

  it("retries a rate-limited send with the same Idempotency-Key, and never double-sends", async () => {
    await mint(1, "2026-12-03");
    const limited = await run(NOW, fakeService([429]));
    expect(limited.hark.calls).toHaveLength(1);
    expect(await count(`SELECT count(*) AS n FROM alert_deliveries WHERE status = 'pending'`)).toBe(
      1,
    );
    const retry = await run(at(1));
    expect(retry.hark.calls[0].headers["Idempotency-Key"]).toBe(
      limited.hark.calls[0].headers["Idempotency-Key"],
    );
    // A crash after Hark accepted but before D1 recorded it: the ledger says
    // sent, so the replay marks it delivered without calling Hark again.
    await mint(1, "2026-12-03", "x");
    await detectStoryEvents(d, at(2), config);
    await exec(
      `INSERT INTO hark_sends (key, kind, status, events, created_at, sent_at)
       VALUES ('crimeweb-ev_story_x0', 'story', 'sent', 1, unixepoch(), unixepoch())`,
    );
    const replay = fakeService();
    await deliverAlerts(d, at(2), config, { hark: replay.fetcher });
    expect(replay.calls).toHaveLength(0);
    expect(
      await count(
        `SELECT count(*) AS n FROM alert_deliveries WHERE event_id = 'ev_story_x0' AND status = 'sent'`,
      ),
    ).toBe(1);
  });

  it("an unknown webhook fails without ever writing the URL down", async () => {
    await mint(1, "2026-12-03");
    await run(NOW, fakeService([404]));
    const stored = await rows<{ error: string }>(`SELECT error FROM hark_sends`);
    expect(stored[0].error).toBe("unknown webhook (token rotated?)");
    const everything = JSON.stringify([
      ...(await rows(`SELECT * FROM hark_sends`)),
      ...(await rows(`SELECT * FROM alert_deliveries`)),
    ]);
    expect(everything).not.toContain("SECRET_TOKEN");
  });

  it("with Hark switched off or unconfigured, nothing waits for it", async () => {
    await saveAlertSettings(d, "owner", { harkEnabled: false }, NOW);
    await mint(1, "2026-12-03");
    expect((await run(NOW)).hark.calls).toHaveLength(0);
    expect(await count(`SELECT count(*) AS n FROM alert_deliveries`)).toBe(0);
  });
});

describe("followed stories over Web Push", () => {
  beforeEach(async () => {
    await follow(d, "alice", "known");
    await subscribe("alice");
  });

  it("a new chapter reaches a follower's device, encrypted, with spoiler-safe copy", async () => {
    await told("known", "mi_k2", "src_dl", "2026-12-04", "He pleaded guilty to murder.");
    const { detected, push, hark } = await run(NOW);
    expect(detected.events).toMatchObject({ new_chapter: 1, ending: 1 });
    // Two alerts for one reader at once: one push.
    expect(push.calls).toHaveLength(1);
    expect(push.calls[0].url).toBe("https://fcm.googleapis.com/fcm/send/alice");
    expect(push.calls[0].headers["Content-Encoding"]).toBe("aes128gcm");
    expect(push.calls[0].body).toBeInstanceOf(Uint8Array);
    // Alice is not the owner: no Hark.
    expect(hark.calls).toHaveLength(0);
    const ev = await rows<{ payload: string }>(`SELECT payload FROM story_events`);
    expect(JSON.stringify(ev)).not.toMatch(/guilty/i);
  });

  it("a backfilled old episode is not 'a new chapter aired'", async () => {
    await told("known", "mi_old", "src_dl", "2019-05-01");
    expect((await run(NOW)).detected.events.new_chapter).toBe(0);
  });

  it("broke wide when a second programme picks it up", async () => {
    await told("known", "mi_k3", "src_dl", "2026-11-28");
    expect((await run(NOW)).detected.events).toMatchObject({ new_chapter: 1, broke_wide: 0 });
    await told("known", "mi_k4", "src_2020", "2026-12-04");
    const { detected } = await run(at(1));
    expect(detected.events).toMatchObject({ new_chapter: 1, broke_wide: 1 });
  });

  it("a merge that makes a story broke wide is not news", async () => {
    await insertCase("other", "Leslie Preer, revisited");
    await told("other", "mi_o1", "src_2020", "2025-10-20");
    await run(NOW);
    await exec(`UPDATE coverage SET case_id = 'known' WHERE case_id = 'other'`);
    await exec(`UPDATE cases SET merged_into = 'known' WHERE id = 'other'`);
    expect((await run(at(1))).detected.events).toEqual({
      new_story: 0,
      new_chapter: 0,
      broke_wide: 0,
      ending: 0,
    });
  });

  it("respects the per-story toggle and the master switch", async () => {
    await setStoryAlert(d, "alice", "known", "new_chapter", false, NOW);
    expect(await loadStoryAlerts(d, "alice", "known", config)).toMatchObject({
      newChapter: false,
      brokeWide: true,
    });
    await told("known", "mi_k4", "src_dl", "2026-12-04");
    expect((await run(NOW)).push.calls).toHaveLength(0);

    await setStoryAlert(d, "alice", "known", "new_chapter", null, NOW);
    await saveAlertSettings(d, "alice", { enabled: false }, NOW);
    await told("known", "mi_k5", "src_dl", "2026-12-05");
    expect((await run(at(1))).push.calls).toHaveLength(0);
  });

  it("the owner following a story hears on Hark too", async () => {
    await follow(d, "owner", "known");
    await told("known", "mi_k6", "src_dl", "2026-12-04");
    const { hark } = await run(NOW);
    expect((hark.calls[0].body as { body: string }).body).toBe(
      "New chapter: Dateline has told more of Murder of Leslie Preer.",
    );
  });

  it("the owner hears on Hark only, unless they ask for their browsers too", async () => {
    await follow(d, "owner", "known");
    await subscribe("owner");
    await told("known", "mi_o1", "src_dl", "2026-12-04");
    const first = await run(NOW);
    expect(first.hark.calls).toHaveLength(1);
    // Alice still gets hers; the owner's device gets nothing.
    expect(first.push.calls.map((c) => c.url)).toEqual([
      "https://fcm.googleapis.com/fcm/send/alice",
    ]);

    await saveAlertSettings(d, "owner", { pushAlso: true }, NOW);
    await told("known", "mi_o2", "src_dl", "2026-12-05");
    const both = await run(at(1));
    expect(both.hark.calls).toHaveLength(1);
    expect(both.push.calls.map((c) => c.url).sort()).toEqual([
      "https://fcm.googleapis.com/fcm/send/alice",
      "https://fcm.googleapis.com/fcm/send/owner",
    ]);
  });

  it("with Hark off or unconfigured, the owner falls back to Web Push", async () => {
    await follow(d, "owner", "known");
    await subscribe("owner");
    await saveAlertSettings(d, "owner", { harkEnabled: false }, NOW);
    await told("known", "mi_o3", "src_dl", "2026-12-04");
    const off = await run(NOW);
    expect(off.hark.calls).toHaveLength(0);
    expect(off.push.calls.map((c) => c.url)).toContain("https://fcm.googleapis.com/fcm/send/owner");

    await saveAlertSettings(d, "owner", { harkEnabled: true }, NOW);
    config = { ...config, harkUrl: null };
    await told("known", "mi_o4", "src_dl", "2026-12-05");
    const unset = await run(at(1));
    expect(unset.push.calls.map((c) => c.url)).toContain(
      "https://fcm.googleapis.com/fcm/send/owner",
    );
  });

  it("'also send to this browser' does nothing for anyone but the owner", async () => {
    await saveAlertSettings(d, "alice", { pushAlso: true }, NOW);
    expect((await loadAlertSettings(d, "alice", config)).settings.pushAlso).toBe(false);
  });

  it("drops a subscription the push service says is gone", async () => {
    await told("known", "mi_k7", "src_dl", "2026-12-04");
    await run(NOW, fakeService(), fakeService([410]));
    expect(await count(`SELECT count(*) AS n FROM push_subscriptions`)).toBe(0);
  });

  it("caps pushes per reader per day", async () => {
    for (let i = 0; i < 8; i++) {
      await told("known", `mi_c${i}`, "src_dl", "2026-12-04");
      await run(at(i * 0.1));
    }
    const pushes = await count(
      `SELECT count(DISTINCT batch_key) AS n FROM alert_deliveries WHERE channel = 'webpush' AND status = 'sent'`,
    );
    expect(pushes).toBe(6);
  });
});

describe("settings", () => {
  it("defaults: alerts on, new stories on for the owner only, Hark only for the owner", async () => {
    const owner = await loadAlertSettings(d, "owner", config);
    const alice = await loadAlertSettings(d, "alice", config);
    expect(owner).toMatchObject({ isOwner: true, harkConfigured: true });
    expect(owner.settings).toMatchObject({
      enabled: true,
      newStories: true,
      harkEnabled: true,
      pushAlso: false,
    });
    expect(alice).toMatchObject({ isOwner: false, harkConfigured: false });
    expect(alice.settings).toMatchObject({ newStories: false, harkEnabled: false });
  });

  it("validates quiet hours and time zones", async () => {
    await expect(saveAlertSettings(d, "alice", { quietStart: "25:00" }, NOW)).rejects.toThrow();
    await saveAlertSettings(
      d,
      "alice",
      { quietStart: "22:30", quietEnd: "07:00", timeZone: "Mars/Olympus" },
      NOW,
    );
    const s = (await loadAlertSettings(d, "alice", config)).settings;
    expect(s.quiet).toEqual({ start: 22 * 60 + 30, end: 7 * 60, timeZone: null });
  });

  it("refuses subscriptions that aren't a push service", async () => {
    await expect(
      savePushSubscription(
        d,
        "alice",
        { endpoint: "https://169.254.169.254/latest", keys: { p256dh: "x", auth: "y" } },
        null,
        NOW,
      ),
    ).rejects.toThrow(/push service/);
  });

  it("rate-limits the test buttons", async () => {
    expect(await claimTestSlot(d, "alice", NOW)).toBe(true);
    expect(await claimTestSlot(d, "alice", new Date(NOW.getTime() + 5_000))).toBe(false);
    expect(await claimTestSlot(d, "alice", new Date(NOW.getTime() + 31_000))).toBe(true);
  });
});
