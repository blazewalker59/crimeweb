import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { createAuth, isInvited } from "@/lib/auth";
import { normalizeHeaders } from "@/lib/headers";

export interface SignedInUser {
  id: string;
  email: string;
  name: string;
}

/**
 * The session user, or null.
 *
 * The allowlist is re-checked here, not only at sign-up. The sign-up hook in
 * lib/auth.ts only runs when a user row is CREATED, so removing someone from
 * ALLOWLIST_EMAILS used to leave their existing account and sessions working
 * indefinitely. Checking per request makes removal take effect immediately.
 *
 * `createServerOnlyFn` so the compiler removes the body — and with it the
 * server-only header access — from the client bundle, which a plain exported
 * function would drag along.
 */
const sessionUser = createServerOnlyFn(async (): Promise<SignedInUser | null> => {
  const session = await createAuth().api.getSession({
    headers: normalizeHeaders(getRequestHeaders()),
  });
  if (!session || !isInvited(session.user.email)) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
  };
});

/**
 * The signed-in user, or null. Every allowlisted user has equal authority over
 * the case graph (ADR-0002), so there is no role to resolve — the id is here
 * because graph mutations are attributed to it.
 */
export const currentUser = createServerFn({ method: "GET" }).handler(
  async (): Promise<SignedInUser | null> => await sessionUser(),
);

/**
 * For use INSIDE server function handlers.
 *
 * Route `beforeLoad` guards only stop the page rendering; every server function
 * is also a public HTTP endpoint, so each one that reads or writes the case
 * graph must check the session itself.
 */
export const requireUser = createServerOnlyFn(async (): Promise<SignedInUser> => {
  const user = await sessionUser();
  if (!user) throw new Error("Not signed in");
  return user;
});

/** The session user or null, for server code that must not throw when signed out. */
export const sessionUserOrNull = createServerOnlyFn(
  async (): Promise<SignedInUser | null> => await sessionUser(),
);
