import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { requireUser } from "./auth";
import { resolveCaseId } from "./coverage-points";
import {
  claimTestSlot,
  deletePushSubscription,
  loadAlertSettings,
  pushSubscriptionsOf,
  saveAlertSettings,
  savePushSubscription,
  setStoryAlert,
} from "./alerts-data";
import { alertConfig, sendHarkOnce } from "./ingest/alerts";
import type { AlertSettingsPatch, PushSubscriptionInput } from "./alerts-data";
import type { FollowedKind } from "@/lib/alerts";
import { db } from "@/db";
import { appIconUrl } from "@/lib/alerts";
import { sendPush } from "@/lib/web-push";

/**
 * "Tell me when" settings, devices and tests (ADR-0008). Each handler calls
 * `requireUser()`: server functions are public HTTP endpoints. Nothing here
 * returns a secret — the VAPID public key is public by design, and the Hark
 * webhook URL never leaves the Worker.
 */

export const getAlertSettings = createServerFn({ method: "GET" }).handler(async () => {
  const user = await requireUser();
  return await loadAlertSettings(db(), user.id, alertConfig(env));
});

export const updateAlertSettings = createServerFn({ method: "POST" })
  .validator((patch: AlertSettingsPatch) => {
    if (typeof patch !== "object" || patch === null) throw new Error("settings required");
    return patch;
  })
  .handler(async ({ data }) => {
    const user = await requireUser();
    await saveAlertSettings(db(), user.id, data, new Date());
    return { ok: true };
  });

export const subscribePush = createServerFn({ method: "POST" })
  .validator((sub: PushSubscriptionInput) => {
    if (typeof sub?.endpoint !== "string" || typeof sub.keys?.p256dh !== "string")
      throw new Error("subscription required");
    return sub;
  })
  .handler(async ({ data }) => {
    const user = await requireUser();
    await savePushSubscription(
      db(),
      user.id,
      data,
      getRequestHeader("user-agent") ?? null,
      new Date(),
    );
    return { ok: true };
  });

export const unsubscribePush = createServerFn({ method: "POST" })
  .validator((endpoint: unknown) => {
    if (typeof endpoint !== "string") throw new Error("endpoint required");
    return endpoint;
  })
  .handler(async ({ data: endpoint }) => {
    const user = await requireUser();
    await deletePushSubscription(db(), user.id, endpoint);
    return { ok: true };
  });

const TEST_BODY = "Test from CrimeWeb: alerts reach this device. Nothing was spoiled.";

/** Send a test push to every device of this reader, now — quiet hours aside. */
export const sendTestPush = createServerFn({ method: "POST" }).handler(async () => {
  const user = await requireUser();
  const d = db();
  const now = new Date();
  const config = alertConfig(env);
  if (!config.vapid) return { sent: 0, devices: 0, error: "Web Push isn't configured here." };
  const subs = await pushSubscriptionsOf(d, user.id);
  if (subs.length === 0) return { sent: 0, devices: 0, error: "No device is subscribed yet." };
  if (!(await claimTestSlot(d, user.id, now)))
    return { sent: 0, devices: subs.length, error: "One test every 30 seconds." };
  let sent = 0;
  for (const sub of subs) {
    const r = await sendPush(
      sub,
      { title: "CrimeWeb", body: TEST_BODY, url: `${config.baseUrl}/settings`, tag: "test" },
      config.vapid,
      { now, ttlSeconds: 600 },
    ).catch(() => ({ ok: false as const }));
    if (r.ok) sent++;
  }
  return { sent, devices: subs.length, error: sent === 0 ? "No device accepted it." : null };
});

/** The owner's Hark test. Owner only; the webhook URL stays on the server. */
export const sendTestHark = createServerFn({ method: "POST" }).handler(async () => {
  const user = await requireUser();
  const d = db();
  const now = new Date();
  const config = alertConfig(env);
  const view = await loadAlertSettings(d, user.id, config);
  if (!view.isOwner) return { ok: false, error: "Hark is the owner's channel." };
  if (!config.harkUrl) return { ok: false, error: "HARK_WEBHOOK_URL isn't set." };
  if (!(await claimTestSlot(d, user.id, now)))
    return { ok: false, error: "One test every 30 seconds." };
  const r = await sendHarkOnce(
    d,
    now,
    config.harkUrl,
    `crimeweb-test-${now.getTime()}`,
    "test",
    0,
    {
      title: "CrimeWeb",
      body: TEST_BODY,
      summary: "Test from CrimeWeb",
      url: `${config.baseUrl}/settings`,
      imageUrl: appIconUrl(config.baseUrl),
    },
  );
  return r.ok
    ? { ok: true, error: null }
    : { ok: false, error: `Hark said ${r.status}: ${r.error}` };
});

const KINDS: Array<FollowedKind> = ["new_chapter", "broke_wide", "ending"];

/** A per-story "tell me when" toggle; null goes back to the user's setting. */
export const setStoryAlertFn = createServerFn({ method: "POST" })
  .validator((input: { caseId: string; kind: FollowedKind; on: boolean | null }) => {
    if (typeof input.caseId !== "string" || !KINDS.includes(input.kind))
      throw new Error("caseId and kind required");
    return {
      caseId: input.caseId,
      kind: input.kind,
      on: input.on === null ? null : input.on === true,
    };
  })
  .handler(async ({ data }) => {
    const user = await requireUser();
    const d = db();
    const live = await resolveCaseId(d, data.caseId);
    if (live === null) throw new Error("No such story");
    await setStoryAlert(d, user.id, live, data.kind, data.on, new Date());
    return { ok: true };
  });
