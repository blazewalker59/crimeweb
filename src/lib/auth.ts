import { env } from "cloudflare:workers";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { db } from "@/db";
import { isAllowed, parseAllowlist } from "@/lib/allowlist";
import { resolveAuthBaseURL } from "@/lib/auth-base-url";

/**
 * Auth for CrimeWeb v2 — Google sign-in restricted to an invite allowlist.
 *
 * Per ADR-0002 there is deliberately no signup, no moderation and no roles:
 * every allowlisted user has equal authority over the case graph, and the
 * audit trail plus one-click reversal is the entire error-correction
 * mechanism. That is only defensible while the allowlist stays small.
 */

/** Whether `email` is on the invite list. Fails closed — see lib/allowlist. */
export function isInvited(email: string | null | undefined): boolean {
  return isAllowed(email, parseAllowlist(env.ALLOWLIST_EMAILS));
}

// Built per request: the D1 client is an I/O binding and must be created
// inside a request context.
export function createAuth() {
  return betterAuth({
    database: drizzleAdapter(db(), { provider: "sqlite" }),
    secret: env.BETTER_AUTH_SECRET,
    // Canonical origin plus the legacy workers.dev host — see lib/auth-base-url.
    baseURL: resolveAuthBaseURL(env.BETTER_AUTH_URL, env.BETTER_AUTH_EXTRA_HOSTS),
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
      },
    },
    databaseHooks: {
      user: {
        create: {
          // For OAuth the email is not in the request body, so the allowlist
          // is enforced here — after Google resolves the email, before the
          // user row is created. A disallowed email never gets a row.
          before: async (newUser: { email: string }) => {
            if (!isInvited(newUser.email)) {
              throw new APIError("FORBIDDEN", {
                message: "This email is not on the CrimeWeb invite list.",
              });
            }
            return await Promise.resolve({ data: newUser });
          },
        },
      },
    },
    // Must be last.
    plugins: [tanstackStartCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
