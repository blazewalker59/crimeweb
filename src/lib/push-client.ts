/**
 * This device's Web Push subscription (client only, ADR-0008).
 *
 * Push needs the service worker, which registers in production builds only;
 * on iPhone it also needs CrimeWeb added to the Home Screen.
 */
import { b64urlDecode } from "./web-push";

export type DevicePushState = "unsupported" | "no-worker" | "denied" | "off" | "on";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function devicePushState(): Promise<{
  state: DevicePushState;
  endpoint: string | null;
}> {
  if (!pushSupported()) return { state: "unsupported", endpoint: null };
  const reg = await registration();
  if (!reg) return { state: "no-worker", endpoint: null };
  if (Notification.permission === "denied") return { state: "denied", endpoint: null };
  const sub = await reg.pushManager.getSubscription();
  return sub ? { state: "on", endpoint: sub.endpoint } : { state: "off", endpoint: null };
}

/** Ask permission and subscribe; returns what the server stores. */
export async function enableDevicePush(vapidPublicKey: string) {
  const reg = await registration();
  if (!reg)
    throw new Error("The service worker isn't running here (it does in the installed app).");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked for CrimeWeb.");
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64urlDecode(vapidPublicKey),
    }));
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth)
    throw new Error("The browser returned an incomplete subscription.");
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
}

/** Unsubscribe this device; returns the endpoint so the server can forget it. */
export async function disableDevicePush(): Promise<string | null> {
  const reg = pushSupported() ? await registration() : null;
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  await sub.unsubscribe();
  return sub.endpoint;
}
