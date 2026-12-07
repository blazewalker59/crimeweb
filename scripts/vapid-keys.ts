/**
 * Print a fresh Web Push VAPID key pair (ADR-0008).
 *
 *   bun scripts/vapid-keys.ts
 *
 * Locally, paste both lines into .dev.vars. For production, set each as a
 * Worker secret — `wrangler secret put VAPID_PUBLIC_KEY`, then
 * VAPID_PRIVATE_KEY — and never commit the private key. Rotating the pair
 * invalidates every browser subscription; readers re-enable alerts once.
 */
import { generateVapidKeys } from "../src/lib/web-push";

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
