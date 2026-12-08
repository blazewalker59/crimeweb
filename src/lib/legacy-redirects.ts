/**
 * Addresses from before ADR-0009, so old bookmarks and shared links land
 * somewhere useful: a Story or dossier opens its case page, the review and
 * merge benches open Fix, and every other retired section opens Latest.
 */
const TO_HOME = /^\/(reel|briefing|broke-wide|settings|stories|cases)\/?$/;
const TO_FIX = /^\/(review|merge|cutting-room|narration(\/[^/]+)?)\/?$/;
const TO_CASE = /^\/(?:stories|cases)\/([^/]+)\/?$/;

/** Where an old path now lives, or null if it isn't an old path. */
export function legacyRedirect(pathname: string): string | null {
  const c = TO_CASE.exec(pathname);
  if (c) return `/case/${c[1]}`;
  if (TO_FIX.test(pathname)) return "/fix";
  if (TO_HOME.test(pathname)) return "/";
  return null;
}
