/**
 * The invite allowlist, as pure functions so the rule is unit-testable.
 *
 * ADR-0002 makes every allowlisted user an equal editor of the global case
 * graph with no moderation, so the list is the only gate there is. That is why
 * it FAILS CLOSED: an empty or missing `ALLOWLIST_EMAILS` admits nobody. The
 * previous rule (`size > 0 && !has(email)`) admitted EVERY Google account when
 * the var was unset — one typo in wrangler.toml away from an open wiki.
 */

export function parseAllowlist(raw: string | null | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAllowed(email: string | null | undefined, allowlist: Set<string>): boolean {
  if (!email) return false;
  return allowlist.has(email.trim().toLowerCase());
}
