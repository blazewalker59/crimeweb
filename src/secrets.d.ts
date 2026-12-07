/**
 * Worker secrets, declared by interface merging into the Env that
 * `wrangler types` generates.
 *
 * `wrangler types` reads bindings and vars from wrangler.toml, but secrets are
 * set out-of-band with `wrangler secret put` and never appear in config, so it
 * cannot know about them. Declaring them here keeps them type-checked without
 * committing values or depending on a gitignored .dev.vars.
 *
 * Note this augments `Cloudflare.Env` specifically: the `env` export from
 * `cloudflare:workers` is typed as that, not as the global `Env`.
 *
 * Set with: wrangler secret put <NAME>
 */
declare namespace Cloudflare {
  interface Env {
    TMDB_API_KEY: string;
    BETTER_AUTH_SECRET: string;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;

    // Alerts (ADR-0008). All optional: a channel without its keys is off.
    /** Web Push VAPID keys, base64url (scripts/vapid-keys.ts makes a pair). */
    VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    /** mailto: or https: contact the push services can reach. */
    VAPID_SUBJECT?: string;
    /** The owner's Hark webhook. Its path is the credential: never log it. */
    HARK_WEBHOOK_URL?: string;

    // Optional plain vars; see README "Secrets and configuration".
    /** Public origin for links in notifications; defaults to BETTER_AUTH_URL. */
    PUBLIC_BASE_URL?: string;
    /** Who gets Hark; defaults to the first ALLOWLIST_EMAILS entry. */
    ALERT_OWNER_EMAIL?: string;
  }
}
