import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { loadCoveragePoints } from "../coverage-points";
import { isHarkUrl, sendHark } from "../hark";
import { loadStoryInputs } from "../story-data";
import { normName, normTitle } from "./parse";
import type { Db } from "../coverage-points";
import type { StoryInput } from "../story-data";
import type { Fetcher } from "../hark";
import type { AlertKind, EventPayload, FollowedKind } from "@/lib/alerts";
import type { VapidKeys } from "@/lib/web-push";
import {
  alertDeliveries,
  harkSends,
  pushSubscriptions,
  storyAlertState,
  storyEvents,
  user,
  userSettings,
  userStorySettings,
  watchlist,
} from "@/db/schema";
import {
  HARK_LIMITS,
  alertCopy,
  appIconUrl,
  digestCopy,
  isQuiet,
  localMinutes,
  planHark,
} from "@/lib/alerts";
import { parseAllowlist } from "@/lib/allowlist";
import { airOrder, isEnded, phaseIndex } from "@/lib/chapters";
import { daysBetween, groupByCase, waves } from "@/lib/convergence";
import { classifyTellings, programmeName } from "@/lib/story";
import { sendPush } from "@/lib/web-push";

/**
 * "Tell me when" (ADR-0008), the cron half: DETECT what changed in each
 * Story since the last run, FAN OUT to the readers who asked, and DELIVER —
 * Web Push to readers' devices, Hark to the owner.
 *
 * Detection is a diff against `story_alert_state`, the last run's snapshot.
 * Everything is idempotent: an event's dedupe key, a delivery's unique
 * (event, user, channel), and Hark's Idempotency-Key recorded in hark_sends
 * mean a retried or overlapping run never alerts twice.
 */

/** Aired within this many days: news. Older arrivals are backfill. */
export const FRESH_DAYS = 14;
/** Web pushes per reader per UTC day; the rest coalesce or wait. */
export const PUSH_DAILY_CAP = 6;
const PUSH_MAX_AGE_DAYS = 3;
const MAX_ATTEMPTS = 3;

export interface AlertConfig {
  /** Public origin for links, e.g. https://crimeweb.example.workers.dev */
  baseUrl: string;
  ownerEmail: string | null;
  vapid: VapidKeys | null;
  harkUrl: string | null;
}

export function alertConfig(e: Partial<Cloudflare.Env>): AlertConfig {
  const baseUrl = (e.PUBLIC_BASE_URL || e.BETTER_AUTH_URL || "").replace(/\/+$/, "");
  const owner = (e.ALERT_OWNER_EMAIL?.trim() || [...parseAllowlist(e.ALLOWLIST_EMAILS)][0]) ?? null;
  return {
    baseUrl,
    ownerEmail: owner ? owner.toLowerCase() : null,
    vapid:
      e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY
        ? {
            publicKey: e.VAPID_PUBLIC_KEY,
            privateKey: e.VAPID_PRIVATE_KEY,
            // Push services want a contact; the site itself will do.
            subject: e.VAPID_SUBJECT || baseUrl,
          }
        : null,
    harkUrl: isHarkUrl(e.HARK_WEBHOOK_URL) ? e.HARK_WEBHOOK_URL : null,
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

type SettingsRow = typeof userSettings.$inferSelect;

export interface AlertSettings {
  enabled: boolean;
  newChapter: boolean;
  brokeWide: boolean;
  ending: boolean;
  newStories: boolean;
  harkEnabled: boolean;
  digestOnly: boolean;
  /** The owner's "also send to this browser" (Hark otherwise takes it all). */
  pushAlso: boolean;
  quiet: { start: number | null; end: number | null; timeZone: string | null };
}

/** A reader's alert settings with every default applied. */
export function resolveSettings(row: SettingsRow | undefined, isOwner: boolean): AlertSettings {
  return {
    enabled: row?.alertsEnabled ?? true,
    newChapter: row?.alertNewChapter ?? true,
    brokeWide: row?.alertBrokeWide ?? true,
    ending: row?.alertEnding ?? true,
    newStories: row?.alertNewStories ?? isOwner,
    harkEnabled: isOwner && (row?.harkEnabled ?? true),
    digestOnly: row?.harkDigestOnly ?? false,
    pushAlso: isOwner && (row?.ownerPushAlso ?? false),
    quiet: {
      start: row?.quietStart ?? null,
      end: row?.quietEnd ?? null,
      timeZone: row?.timeZone ?? null,
    },
  };
}

const KIND_SETTING: Record<FollowedKind, "newChapter" | "brokeWide" | "ending"> = {
  new_chapter: "newChapter",
  broke_wide: "brokeWide",
  ending: "ending",
};
const KIND_STORY_COLUMN = {
  new_chapter: "alertNewChapter",
  broke_wide: "alertBrokeWide",
  ending: "alertEnding",
} as const;

/** The owner's user id once they have signed in; "owner" before that. */
export async function ownerUserId(d: Db, config: AlertConfig): Promise<string | null> {
  if (!config.ownerEmail) return null;
  const [row] = await d
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${config.ownerEmail}`);
  return row?.id ?? "owner";
}

// ── Detect ───────────────────────────────────────────────────────────────────

export interface DetectReport {
  /** True on the first run: the snapshot was taken and nothing alerted. */
  initialised: boolean;
  events: Record<AlertKind, number>;
  /** New Stories not announced because they look like a known one minted twice. */
  likelyDuplicates: number;
  deliveries: number;
}

interface NewEvent {
  id: string;
  caseId: string;
  kind: AlertKind;
  mediaId: string | null;
  dedupeKey: string;
  payload: EventPayload;
  fresh: boolean;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function detectStoryEvents(
  d: Db,
  now: Date,
  config: AlertConfig,
): Promise<DetectReport> {
  const [inputs, points, states] = await Promise.all([
    loadStoryInputs(d),
    loadCoveragePoints(d),
    d.select().from(storyAlertState),
  ]);
  const report: DetectReport = {
    initialised: states.length === 0,
    events: { new_story: 0, new_chapter: 0, broke_wide: 0, ending: 0 },
    likelyDuplicates: 0,
    deliveries: 0,
  };
  const prev = new Map(states.map((s) => [s.caseId, s]));
  // Every telling any Story ever had — merged-away Stories included — so a
  // telling moved by a merge (or its undo) is never news.
  const known = new Set(states.flatMap((s) => s.tellings));
  const byCase = groupByCase(points);
  const today = iso(now);

  // Victim names and titles of Stories already announced: a "new" Story
  // matching one is almost certainly the same incident minted twice, and
  // belongs in the merge queue, not on the owner's phone.
  const seenNames = new Map<string, string>();
  const seenTitles = new Map<string, string>();
  const remember = (id: string, input: StoryInput) => {
    seenTitles.set(normTitle(input.case.displayTitle), id);
    for (const p of input.people) if (p.role === "victim") seenNames.set(normName(p.name), id);
  };
  for (const [id, input] of inputs) if (prev.has(id)) remember(id, input);

  const events: Array<NewEvent> = [];
  const changed: Array<typeof storyAlertState.$inferInsert> = [];
  for (const [caseId, input] of inputs) {
    const confirmed = input.tellings.filter((t) => t.status === "confirmed");
    if (confirmed.length === 0) continue;
    const ids = confirmed.map((t) => t.mediaId).sort();
    const classified = classifyTellings(confirmed, input.narration);
    const ended = isEnded(classified);
    const storyWaves = waves(byCase.get(caseId) ?? []);
    const brokeWide = storyWaves.some((w) => w.convergedAt !== null);
    const p = prev.get(caseId);
    if (
      !p ||
      p.brokeWide !== brokeWide ||
      p.ended !== ended ||
      p.tellings.length !== ids.length ||
      p.tellings.some((t, i) => t !== ids[i])
    )
      changed.push({ caseId, tellings: ids, brokeWide, ended, updatedAt: now });
    if (report.initialised) continue;

    const arrived = classified.filter((t) => !known.has(t.mediaId));
    const isFresh = (t: { releasedAt: string | null }) =>
      t.releasedAt !== null &&
      t.releasedAt <= today &&
      daysBetween(t.releasedAt, today) <= FRESH_DAYS;
    const base = { caseId, caseTitle: input.case.displayTitle, location: input.case.location };

    if (!p) {
      // Formed from tellings another Story already had (an undone merge, a
      // re-targeted link): not a new Story.
      if (arrived.length !== confirmed.length) continue;
      const dup =
        seenTitles.get(normTitle(input.case.displayTitle)) ??
        input.people
          .filter((x) => x.role === "victim")
          .map((x) => seenNames.get(normName(x.name)))
          .find(Boolean);
      remember(caseId, input);
      if (dup && dup !== caseId) {
        report.likelyDuplicates++;
        continue;
      }
      const first = airOrder(classified)[0];
      // A still can show a courtroom: only one from a telling that stops
      // before the accused may ride along (ADR-0006's shield, on a lock screen).
      const safeStill = airOrder(classified).find(
        (t) => t.stillPath && phaseIndex(t.reaches) < phaseIndex("accused"),
      );
      events.push({
        id: `ev_story_${caseId}`,
        caseId,
        kind: "new_story",
        mediaId: first.mediaId,
        dedupeKey: `story:${caseId}`,
        fresh: classified.some(isFresh),
        payload: {
          ...base,
          sourceName: programmeName(first),
          stillPath: safeStill?.stillPath ?? null,
        },
      });
      continue;
    }

    // A known Story. Only tellings that have aired, recently, are news; a
    // backfilled episode from 2015 is not "a new chapter aired".
    const fresh = arrived.filter(isFresh);
    for (const t of fresh) {
      events.push({
        id: `ev_ch_${t.mediaId}`,
        caseId,
        kind: "new_chapter",
        mediaId: t.mediaId,
        dedupeKey: `chapter:${t.mediaId}`,
        fresh: true,
        payload: { ...base, sourceName: programmeName(t), stillPath: null },
      });
    }
    // Broke wide and the ending only count when a new telling caused them;
    // a merge or an edited span changing the shape is not news.
    const latest = fresh.at(-1);
    if (latest && brokeWide && !p.brokeWide) {
      const wave = [...storyWaves].reverse().find((w) => w.convergedAt !== null)!;
      events.push({
        id: `ev_wide_${caseId}_${wave.start}`,
        caseId,
        kind: "broke_wide",
        mediaId: latest.mediaId,
        dedupeKey: `wide:${caseId}:${wave.start}`,
        fresh: true,
        payload: { ...base, sourceName: programmeName(latest), stillPath: null },
      });
    }
    if (latest && ended && !p.ended) {
      events.push({
        id: `ev_end_${caseId}`,
        caseId,
        kind: "ending",
        mediaId: latest.mediaId,
        dedupeKey: `ending:${caseId}`,
        fresh: true,
        payload: { ...base, sourceName: programmeName(latest), stillPath: null },
      });
    }
  }

  // Snapshot first: if fan-out fails, the next run must not re-detect.
  for (let i = 0; i < changed.length; i += 50) {
    const stmts = changed.slice(i, i + 50).map((row) =>
      d
        .insert(storyAlertState)
        .values(row)
        .onConflictDoUpdate({
          target: storyAlertState.caseId,
          set: {
            tellings: row.tellings,
            brokeWide: row.brokeWide,
            ended: row.ended,
            updatedAt: now,
          },
        }),
    );
    const [first, ...rest] = stmts;
    if (first) await d.batch([first, ...rest]);
  }

  const inserted: Array<NewEvent> = [];
  for (const e of events) {
    const rows = await d
      .insert(storyEvents)
      .values({ ...e, detectedAt: now })
      .onConflictDoNothing()
      .returning({ id: storyEvents.id });
    if (rows.length > 0) {
      inserted.push(e);
      report.events[e.kind]++;
    }
  }
  report.deliveries = await fanOut(d, now, config, inserted);
  return report;
}

/** Who hears about each new event, on which channel. */
async function fanOut(
  d: Db,
  now: Date,
  config: AlertConfig,
  events: Array<NewEvent>,
): Promise<number> {
  if (events.length === 0) return 0;
  const caseIds = [...new Set(events.map((e) => e.caseId))];
  const [owner, settings, subs, followers, storySettings] = await Promise.all([
    ownerUserId(d, config),
    d.select().from(userSettings),
    d.selectDistinct({ userId: pushSubscriptions.userId }).from(pushSubscriptions),
    d
      .select({ userId: watchlist.userId, caseId: watchlist.caseId })
      .from(watchlist)
      .where(inArray(watchlist.caseId, caseIds)),
    d.select().from(userStorySettings).where(inArray(userStorySettings.caseId, caseIds)),
  ]);
  const settingsOf = new Map(settings.map((s) => [s.userId, s]));
  const resolved = (userId: string) => resolveSettings(settingsOf.get(userId), userId === owner);
  const hasDevice = new Set(subs.map((s) => s.userId));
  // The owner hears on one channel: Hark when it is on, unless they asked
  // for their browsers too. Everyone else is on Web Push alone.
  const harkTakesIt = (userId: string, s: AlertSettings) =>
    userId === owner && config.harkUrl !== null && s.harkEnabled;
  const wantsPush = (userId: string, s: AlertSettings) =>
    hasDevice.has(userId) && (!harkTakesIt(userId, s) || s.pushAlso);
  const storyOf = new Map(storySettings.map((s) => [`${s.userId}|${s.caseId}`, s]));

  const rows: Array<typeof alertDeliveries.$inferInsert> = [];
  const add = (e: NewEvent, userId: string, channel: "webpush" | "hark") =>
    rows.push({
      id: `ad_${e.id}_${channel}_${userId}`,
      eventId: e.id,
      userId,
      channel,
      status: "pending",
      createdAt: now,
    });

  for (const e of events) {
    if (e.kind === "new_story") {
      if (owner && config.harkUrl) {
        const s = resolved(owner);
        if (s.enabled && s.newStories && s.harkEnabled) add(e, owner, "hark");
      }
      for (const userId of hasDevice) {
        const s = resolved(userId);
        if (s.enabled && s.newStories && wantsPush(userId, s)) add(e, userId, "webpush");
      }
      continue;
    }
    for (const f of followers.filter((x) => x.caseId === e.caseId)) {
      const s = resolved(f.userId);
      const override = storyOf.get(`${f.userId}|${e.caseId}`)?.[KIND_STORY_COLUMN[e.kind]];
      if (!s.enabled || !(override ?? s[KIND_SETTING[e.kind]])) continue;
      if (wantsPush(f.userId, s)) add(e, f.userId, "webpush");
      if (harkTakesIt(f.userId, s)) add(e, f.userId, "hark");
    }
  }
  let n = 0;
  for (let i = 0; i < rows.length; i += 50) {
    const out = await d
      .insert(alertDeliveries)
      .values(rows.slice(i, i + 50))
      .onConflictDoNothing()
      .returning({ id: alertDeliveries.id });
    n += out.length;
  }
  return n;
}

// ── Deliver ──────────────────────────────────────────────────────────────────

export interface DeliverReport {
  pushes: number;
  harkIndividual: number;
  harkDigests: number;
  /** Held back by quiet hours or a daily cap; they go out on a later run. */
  deferred: number;
  suppressed: number;
  failed: number;
}

export interface Transports {
  /** Injected in tests; real `fetch` otherwise. */
  push?: Fetcher;
  hark?: Fetcher;
}

const dayStart = (now: Date) => new Date(`${iso(now)}T00:00:00Z`);

async function pendingFor(d: Db, channel: "webpush" | "hark") {
  return await d
    .select({
      id: alertDeliveries.id,
      userId: alertDeliveries.userId,
      attempts: alertDeliveries.attempts,
      eventId: storyEvents.id,
      kind: storyEvents.kind,
      payload: storyEvents.payload,
      fresh: storyEvents.fresh,
      detectedAt: storyEvents.detectedAt,
    })
    .from(alertDeliveries)
    .innerJoin(storyEvents, eq(storyEvents.id, alertDeliveries.eventId))
    .where(and(eq(alertDeliveries.channel, channel), eq(alertDeliveries.status, "pending")))
    .orderBy(storyEvents.detectedAt);
}

async function mark(
  d: Db,
  ids: Array<string>,
  set: Partial<typeof alertDeliveries.$inferInsert>,
): Promise<void> {
  for (let i = 0; i < ids.length; i += 50)
    await d
      .update(alertDeliveries)
      .set(set)
      .where(inArray(alertDeliveries.id, ids.slice(i, i + 50)));
}

export async function deliverAlerts(
  d: Db,
  now: Date,
  config: AlertConfig,
  transports: Transports = {},
): Promise<DeliverReport> {
  const report: DeliverReport = {
    pushes: 0,
    harkIndividual: 0,
    harkDigests: 0,
    deferred: 0,
    suppressed: 0,
    failed: 0,
  };
  // Late is worse than never for "a new chapter aired".
  for (const [channel, days] of [
    ["webpush", PUSH_MAX_AGE_DAYS],
    ["hark", HARK_LIMITS.maxAgeDays],
  ] as const) {
    const expired = await d
      .update(alertDeliveries)
      .set({ status: "suppressed", error: "expired" })
      .where(
        and(
          eq(alertDeliveries.channel, channel),
          eq(alertDeliveries.status, "pending"),
          lt(alertDeliveries.createdAt, new Date(now.getTime() - days * 86_400_000)),
        ),
      )
      .returning({ id: alertDeliveries.id });
    report.suppressed += expired.length;
  }
  const owner = await ownerUserId(d, config);
  const settings = new Map((await d.select().from(userSettings)).map((s) => [s.userId, s]));
  const resolved = (userId: string) => resolveSettings(settings.get(userId), userId === owner);

  await deliverPush(d, now, config, resolved, transports, report);
  await deliverHark(d, now, config, owner, resolved, transports, report);
  return report;
}

async function deliverPush(
  d: Db,
  now: Date,
  config: AlertConfig,
  resolved: (userId: string) => AlertSettings,
  transports: Transports,
  report: DeliverReport,
) {
  const pending = await pendingFor(d, "webpush");
  if (pending.length === 0) return;
  if (!config.vapid) {
    await mark(
      d,
      pending.map((p) => p.id),
      { status: "suppressed", error: "push not configured" },
    );
    report.suppressed += pending.length;
    return;
  }
  const byUser = new Map<string, typeof pending>();
  for (const p of pending) byUser.set(p.userId, [...(byUser.get(p.userId) ?? []), p]);

  for (const [userId, items] of byUser) {
    if (isQuiet(now, resolved(userId).quiet)) {
      report.deferred += items.length;
      continue;
    }
    const [{ n: sentToday }] = await d
      .select({ n: sql<number>`count(DISTINCT ${alertDeliveries.batchKey})` })
      .from(alertDeliveries)
      .where(
        and(
          eq(alertDeliveries.userId, userId),
          eq(alertDeliveries.channel, "webpush"),
          inArray(alertDeliveries.status, ["sent", "digested"]),
          gte(alertDeliveries.sentAt, dayStart(now)),
        ),
      );
    if (sentToday >= PUSH_DAILY_CAP) {
      report.deferred += items.length;
      continue;
    }
    const subs = await d
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    const ids = items.map((i) => i.id);
    if (subs.length === 0) {
      await mark(d, ids, { status: "suppressed", error: "no device" });
      report.suppressed += ids.length;
      continue;
    }
    // Several at once become one notification, not a buzzing phone.
    const single = items.length === 1 ? items[0] : null;
    const copy = single
      ? alertCopy(single.kind, single.payload as EventPayload, config.baseUrl)
      : digestCopy(
          items.map((i) => ({ kind: i.kind, payload: i.payload as EventPayload })),
          config.baseUrl,
          "today",
        );
    const tag = single ? `story-${(single.payload as EventPayload).caseId}` : "crimeweb-digest";
    const batchKey = `push_${userId}_${now.getTime()}`;
    let delivered = false;
    for (const sub of subs) {
      const result = await sendPush(
        sub,
        { title: copy.title, body: copy.body, url: copy.url, tag },
        config.vapid,
        { now, fetcher: transports.push, topic: tag },
      ).catch((err: unknown) => ({
        ok: false as const,
        gone: false as const,
        status: 0,
        error: err instanceof Error ? err.message : String(err),
      }));
      if (result.ok) {
        delivered = true;
        await d
          .update(pushSubscriptions)
          .set({ lastSentAt: now, failures: 0 })
          .where(eq(pushSubscriptions.id, sub.id));
      } else if (result.gone) {
        await d.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
      } else {
        await d
          .update(pushSubscriptions)
          .set({ failures: sql`${pushSubscriptions.failures} + 1` })
          .where(eq(pushSubscriptions.id, sub.id));
      }
    }
    if (delivered) {
      await mark(d, ids, { status: single ? "sent" : "digested", batchKey, sentAt: now });
      report.pushes++;
    } else {
      const attempts = Math.max(...items.map((i) => i.attempts)) + 1;
      await mark(d, ids, {
        attempts,
        ...(attempts >= MAX_ATTEMPTS ? { status: "failed" as const, error: "push failed" } : {}),
      });
      if (attempts >= MAX_ATTEMPTS) report.failed += ids.length;
    }
  }
}

/** FNV-1a over the delivery ids: the same digest always has the same key. */
function digestKey(ids: Array<string>): string {
  let h = 0x811c9dc5;
  for (const c of [...ids].sort().join("|")) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return `crimeweb-digest-${ids.length}-${(h >>> 0).toString(36)}`;
}

/**
 * Send through the hark_sends ledger: a key already sent is not sent again
 * (a crashed run's replay), and every send is counted for the daily caps.
 */
export async function sendHarkOnce(
  d: Db,
  now: Date,
  url: string,
  key: string,
  kind: "story" | "digest" | "followed" | "test",
  events: number,
  msg: Parameters<typeof sendHark>[1],
  fetcher?: Fetcher,
) {
  const [existing] = await d.select().from(harkSends).where(eq(harkSends.key, key));
  if (existing?.status === "sent") return { ok: true as const, status: 200, replay: true };
  await d
    .insert(harkSends)
    .values({ key, kind, status: "sending", events, createdAt: now })
    .onConflictDoNothing();
  const result = await sendHark(url, msg, key, fetcher);
  await d
    .update(harkSends)
    .set(
      result.ok
        ? { status: "sent", sentAt: now, error: null }
        : { status: result.retry ? "sending" : "failed", error: result.error },
    )
    .where(eq(harkSends.key, key));
  if (!result.ok) console.warn(`[hark] ${kind} ${result.status}: ${result.error}`);
  return { ...result, replay: false };
}

async function deliverHark(
  d: Db,
  now: Date,
  config: AlertConfig,
  owner: string | null,
  resolved: (userId: string) => AlertSettings,
  transports: Transports,
  report: DeliverReport,
) {
  const pending = await pendingFor(d, "hark");
  if (pending.length === 0) return;
  const settings = owner ? resolved(owner) : null;
  if (!config.harkUrl || !settings?.harkEnabled) {
    await mark(
      d,
      pending.map((p) => p.id),
      { status: "suppressed", error: "hark off" },
    );
    report.suppressed += pending.length;
    return;
  }
  if (isQuiet(now, settings.quiet)) {
    report.deferred += pending.length;
    return;
  }

  const sends = await d
    .select({ kind: harkSends.kind, sentAt: harkSends.sentAt })
    .from(harkSends)
    .where(
      and(
        eq(harkSends.status, "sent"),
        gte(harkSends.sentAt, new Date(now.getTime() - 86_400_000)),
      ),
    )
    .orderBy(desc(harkSends.sentAt));
  const today = sends.filter((s) => s.sentAt && s.sentAt >= dayStart(now));
  const plan = planHark(
    pending.map((p) => ({
      deliveryId: p.id,
      kind: p.kind,
      fresh: p.fresh,
      detectedAt: p.detectedAt.getTime(),
    })),
    {
      digestOnly: settings.digestOnly,
      individualSentToday: today.filter((s) => s.kind === "story" || s.kind === "followed").length,
      digestsSentToday: today.filter((s) => s.kind === "digest").length,
      lastDigestAt: sends.find((s) => s.kind === "digest")?.sentAt?.getTime() ?? null,
      now: now.getTime(),
    },
  );
  const byId = new Map(pending.map((p) => [p.id, p]));

  const avatar = appIconUrl(config.baseUrl);
  for (const id of plan.individual) {
    const p = byId.get(id)!;
    const copy = alertCopy(p.kind, p.payload as EventPayload, config.baseUrl);
    copy.imageUrl ??= avatar;
    const key = `crimeweb-${p.eventId}`;
    const result = await sendHarkOnce(
      d,
      now,
      config.harkUrl,
      key,
      p.kind === "new_story" ? "story" : "followed",
      1,
      copy,
      transports.hark,
    );
    if (result.ok) {
      await mark(d, [id], { status: "sent", batchKey: key, sentAt: now });
      report.harkIndividual++;
    } else if (result.retry) {
      // Rate-limited or down: everything else waits for the next run.
      report.deferred += pending.length;
      return;
    } else {
      await mark(d, [id], { status: "failed", error: result.error, attempts: p.attempts + 1 });
      report.failed++;
      if (result.status === 404) return;
    }
  }

  if (plan.digest.length > 0) {
    const items = plan.digest.map((id) => byId.get(id)!);
    const evening = localMinutes(now, settings.quiet.timeZone);
    const copy = digestCopy(
      items.map((i) => ({ kind: i.kind, payload: i.payload as EventPayload })),
      config.baseUrl,
      evening >= 17 * 60 || evening < 5 * 60 ? "tonight" : "today",
    );
    copy.imageUrl ??= avatar;
    const key = digestKey(plan.digest);
    const result = await sendHarkOnce(
      d,
      now,
      config.harkUrl,
      key,
      "digest",
      items.length,
      copy,
      transports.hark,
    );
    if (result.ok) {
      await mark(d, plan.digest, { status: "digested", batchKey: key, sentAt: now });
      report.harkDigests++;
    } else if (!result.retry) {
      await mark(d, plan.digest, { status: "failed", error: result.error });
      report.failed += items.length;
    } else {
      report.deferred += items.length;
    }
  }
  report.deferred += pending.length - plan.individual.length - plan.digest.length;
}
