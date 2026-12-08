/**
 * Signing out on this device (client only).
 *
 * Signed-in pages are only for invitees, so nothing of them may outlive the
 * session here:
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

export async function signOutOfThisDevice(): Promise<void> {
  await authClient.signOut();
  await purgeClientCaches();
  window.location.assign("/signin");
}
