/**
 * Air dates are calendar dates (YYYY-MM-DD, from TMDb), not instants, so
 * they are formatted in UTC: a reader in California must not see Friday's
 * Dateline listed under Thursday.
 */
const at = (day: string) => new Date(`${day}T00:00:00Z`);

export function formatDate(day: string | null): string {
  if (!day) return "Undated";
  return at(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "Today", "Yesterday", or "Fri, Jan 23" (with the year when it isn't this one). */
export function dayHeading(day: string, today: string): string {
  const diff = Math.round((at(today).getTime() - at(day).getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return at(day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}

/**
 * Today as YYYY-MM-DD on US Eastern time, where these programs' air dates
 * live. Fixed rather than the reader's zone so the server render and the
 * browser agree.
 */
export function airToday(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Group items by `releasedAt`, keeping their order. */
export function byDay<T extends { releasedAt: string }>(
  items: Array<T>,
): Array<{ day: string; items: Array<T> }> {
  const out: Array<{ day: string; items: Array<T> }> = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last && last.day === item.releasedAt) last.items.push(item);
    else out.push({ day: item.releasedAt, items: [item] });
  }
  return out;
}
