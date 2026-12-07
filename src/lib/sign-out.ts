/**
 * Signing out on this device (client only).
 *
 * Signed-in pages are per reader — their place in each Story, what their
 * shield let through — so nothing of them may outlive the session here:
 * every Cache Storage cache is dropped (and the service worker is asked to
 * do the same), and the page is reloaded rather than routed, so the router's
 * in-memory loader cache goes with it.
 */
import { authClient } from "./auth-client";

export async function purgeClientCaches(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
  } catch {
    // Cache Storage can be unavailable (private mode); nothing to purge then.
  }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    reg?.active?.postMessage({ type: "purge" });
  } catch {
    // No service worker: nothing to tell.
  }
}

export async function signOutOfThisDevice(beforeSignOut?: () => Promise<void>): Promise<void> {
  try {
    // While still signed in: e.g. detach this device from push alerts.
    await beforeSignOut?.();
  } catch {
    // Never let cleanup block signing out.
  }
  await authClient.signOut();
  await purgeClientCaches();
  window.location.assign("/signin");
}
