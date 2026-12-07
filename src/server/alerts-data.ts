import { and, eq } from "drizzle-orm";
import { ownerUserId, resolveSettings } from "./ingest/alerts";
import type { AlertConfig, AlertSettings } from "./ingest/alerts";
import type { Db } from "./coverage-points";
import type { FollowedKind } from "@/lib/alerts";
import { pushSubscriptions, userSettings, userStorySettings } from "@/db/schema";
import { isValidTimeZone } from "@/lib/alerts";
import { b64urlDecode, isPushEndpoint } from "@/lib/web-push";

/**
 * The reader's side of "tell me when" (ADR-0008): settings, devices and
 * per-story toggles, as plain functions over Drizzle for the integration
 * suite. Every function takes the user id explicitly, from `requireUser()`.
 */

export interface AlertSettingsView {
  settings: AlertSettings;
  isOwner: boolean;
  /** Which channels this deployment has keys for. */
  pushConfigured: boolean;
  harkConfigured: boolean;
  /** For `pushManager.subscribe`; public by design. */
  vapidPublicKey: string | null;
  devices: number;
  shieldDefault: boolean;
}

export async function loadAlertSettings(
  d: Db,
  userId: string,
  config: AlertConfig,
): Promise<AlertSettingsView> {
  const [owner, [row], devices] = await Promise.all([
    ownerUserId(d, config),
    d.select().from(userSettings).where(eq(userSettings.userId, userId)),
    d
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId)),
  ]);
  const isOwner = owner === userId;
  return {
    settings: resolveSettings(row, isOwner),
    isOwner,
    pushConfigured: config.vapid !== null,
    harkConfigured: isOwner && config.harkUrl !== null,
    vapidPublicKey: config.vapid?.publicKey ?? null,
    devices: devices.length,
    shieldDefault: row?.spoilerShield ?? true,
  };
}

export interface AlertSettingsPatch {
  enabled?: boolean;
  newChapter?: boolean;
  brokeWide?: boolean;
  ending?: boolean;
  newStories?: boolean;
  harkEnabled?: boolean;
  digestOnly?: boolean;
  /** Owner only: Web Push as well as Hark. */
  pushAlso?: boolean;
  /** "HH:MM" local, or null to clear quiet hours. */
  quietStart?: string | null;
  quietEnd?: string | null;
  timeZone?: string;
}

const toMinutes = (hhmm: string | null | undefined): number | null | undefined => {
  if (hhmm === undefined) return undefined;
  if (hhmm === null || hhmm === "") return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) throw new Error("Times are HH:MM");
  return Number(m[1]) * 60 + Number(m[2]);
};

export async function saveAlertSettings(
  d: Db,
  userId: string,
  patch: AlertSettingsPatch,
  now: Date,
): Promise<void> {
  const bool = (x: unknown) => (typeof x === "boolean" ? x : undefined);
  const set = {
    alertsEnabled: bool(patch.enabled),
    alertNewChapter: bool(patch.newChapter),
    alertBrokeWide: bool(patch.brokeWide),
    alertEnding: bool(patch.ending),
    alertNewStories: bool(patch.newStories),
    harkEnabled: bool(patch.harkEnabled),
    harkDigestOnly: bool(patch.digestOnly),
    ownerPushAlso: bool(patch.pushAlso),
    quietStart: toMinutes(patch.quietStart),
    quietEnd: toMinutes(patch.quietEnd),
    timeZone:
      typeof patch.timeZone === "string" && isValidTimeZone(patch.timeZone)
        ? patch.timeZone
        : undefined,
  };
  const defined = Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined));
  await d
    .insert(userSettings)
    .values({ userId, updatedAt: now, ...defined })
    .onConflictDoUpdate({ target: userSettings.userId, set: { ...defined, updatedAt: now } });
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Register a device. The endpoint must be a known push service (the Worker
 * will POST to it, so an arbitrary URL would be an SSRF), and the keys must
 * be the sizes RFC 8291 requires. An endpoint is one device: re-subscribing
 * from another account moves it.
 */
export async function savePushSubscription(
  d: Db,
  userId: string,
  sub: PushSubscriptionInput,
  userAgent: string | null,
  now: Date,
): Promise<void> {
  if (!isPushEndpoint(sub.endpoint)) throw new Error("Not a push service endpoint");
  let p256dh: Uint8Array;
  let auth: Uint8Array;
  try {
    p256dh = b64urlDecode(sub.keys.p256dh);
    auth = b64urlDecode(sub.keys.auth);
  } catch {
    throw new Error("Malformed subscription keys");
  }
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16)
    throw new Error("Malformed subscription keys");
  const values = {
    userId,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    userAgent: userAgent?.slice(0, 200) ?? null,
    failures: 0,
  };
  await d
    .insert(pushSubscriptions)
    .values({ id: crypto.randomUUID(), endpoint: sub.endpoint, createdAt: now, ...values })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
}

export async function deletePushSubscription(
  d: Db,
  userId: string,
  endpoint: string,
): Promise<void> {
  await d
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

export async function pushSubscriptionsOf(d: Db, userId: string) {
  return await d.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

const STORY_COLUMN = {
  new_chapter: "alertNewChapter",
  broke_wide: "alertBrokeWide",
  ending: "alertEnding",
} as const;

export interface StoryAlerts {
  /** Effective, after the story's overrides and the user's own settings. */
  newChapter: boolean;
  brokeWide: boolean;
  ending: boolean;
  /** The master switch is off: per-story toggles do nothing. */
  allOff: boolean;
}

export async function loadStoryAlerts(
  d: Db,
  userId: string,
  caseId: string,
  config: AlertConfig,
): Promise<StoryAlerts> {
  const [owner, [settings], [story]] = await Promise.all([
    ownerUserId(d, config),
    d.select().from(userSettings).where(eq(userSettings.userId, userId)),
    d
      .select()
      .from(userStorySettings)
      .where(and(eq(userStorySettings.userId, userId), eq(userStorySettings.caseId, caseId))),
  ]);
  const s = resolveSettings(settings, owner === userId);
  return {
    newChapter: story?.alertNewChapter ?? s.newChapter,
    brokeWide: story?.alertBrokeWide ?? s.brokeWide,
    ending: story?.alertEnding ?? s.ending,
    allOff: !s.enabled,
  };
}

export async function setStoryAlert(
  d: Db,
  userId: string,
  caseId: string,
  kind: FollowedKind,
  on: boolean | null,
  now: Date,
): Promise<void> {
  const column = STORY_COLUMN[kind];
  await d
    .insert(userStorySettings)
    .values({ userId, caseId, updatedAt: now, [column]: on })
    .onConflictDoUpdate({
      target: [userStorySettings.userId, userStorySettings.caseId],
      set: { [column]: on, updatedAt: now },
    });
}

/** Test buttons: at most one test every 30 seconds per user. */
export async function claimTestSlot(d: Db, userId: string, now: Date): Promise<boolean> {
  const [row] = await d
    .select({ lastTestAt: userSettings.lastTestAt })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  if (row?.lastTestAt && now.getTime() - row.lastTestAt.getTime() < 30_000) return false;
  await d
    .insert(userSettings)
    .values({ userId, updatedAt: now, lastTestAt: now })
    .onConflictDoUpdate({ target: userSettings.userId, set: { lastTestAt: now } });
  return true;
}
