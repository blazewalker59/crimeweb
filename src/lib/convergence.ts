/**
 * Waves, Convergence and Lag — the model behind the Convergence briefing and
 * the case dossier. Pure: no I/O, so every rule here is unit-tested.
 *
 * Vocabulary is CONTEXT.md's. The short version:
 *
 * - A **Wave** is a run of a Case's Coverage with no gap longer than the decay
 *   window (90 days, the same window Heat uses). A gap longer than that ends
 *   the Wave; the next item starts a new one.
 * - A Wave that spans two or more distinct Sources is a **Convergence**. It
 *   converged at the moment the second Source arrived.
 * - The **Lead Source** of a Convergence covered the Case first in that Wave;
 *   every other Source **followed**, and its **Lag** is the days between the
 *   Wave's first item and that Source's first item.
 * - A Wave that follows an earlier Wave is a **Revival**: the Case went quiet
 *   for longer than the window and came back.
 *
 * Only CONFIRMED Coverage counts, for the reason Heat gives in
 * src/server/ingest/heat.ts: a proposed link is a machine guess awaiting a
 * human, and must not manufacture a Convergence on its own.
 */

export const DAY_MS = 86_400_000;

/** Heat's decay window. Kept identical so "converged" means one thing. */
export const WINDOW_DAYS = 90;

export interface CoveragePoint {
  mediaId: string;
  caseId: string;
  sourceId: string;
  sourceName: string;
  title: string;
  /** Release date as YYYY-MM-DD. Undated items cannot be placed in a Wave. */
  releasedAt: string;
}

export interface SourceArrival {
  sourceId: string;
  sourceName: string;
  /** First release from this Source within the Wave. */
  firstAt: string;
  /** Days after the Wave's first item. 0 for the Lead Source. */
  lagDays: number;
  itemCount: number;
}

export interface Wave {
  start: string;
  end: string;
  points: Array<CoveragePoint>;
  /** In order of arrival; the first is the Lead Source. */
  arrivals: Array<SourceArrival>;
  /** When the second distinct Source arrived, or null for a one-Source Wave. */
  convergedAt: string | null;
  /** Days of quiet before this Wave, or null if it is the Case's first. */
  revivalAfterDays: number | null;
}

const toDay = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
export const daysBetween = (a: string, b: string) => toDay(b) - toDay(a);

const byDateThenSource = (a: CoveragePoint, b: CoveragePoint) =>
  a.releasedAt === b.releasedAt
    ? a.sourceName.localeCompare(b.sourceName)
    : a.releasedAt < b.releasedAt
      ? -1
      : 1;

/** Split ONE Case's Coverage into Waves. Input order does not matter. */
export function waves(points: Array<CoveragePoint>, windowDays = WINDOW_DAYS): Array<Wave> {
  const sorted = [...points].sort(byDateThenSource);
  const groups: Array<Array<CoveragePoint>> = [];
  for (const p of sorted) {
    const current = groups.at(-1);
    const last = current?.at(-1);
    if (current && last && daysBetween(last.releasedAt, p.releasedAt) <= windowDays) {
      current.push(p);
    } else {
      groups.push([p]);
    }
  }

  return groups.map((group, i) => {
    const start = group[0].releasedAt;
    const arrivals: Array<SourceArrival> = [];
    const bySource = new Map<string, SourceArrival>();
    for (const p of group) {
      const seen = bySource.get(p.sourceId);
      if (seen) {
        seen.itemCount++;
        continue;
      }
      const arrival = {
        sourceId: p.sourceId,
        sourceName: p.sourceName,
        firstAt: p.releasedAt,
        lagDays: daysBetween(start, p.releasedAt),
        itemCount: 1,
      };
      bySource.set(p.sourceId, arrival);
      arrivals.push(arrival);
    }
    const previous = i > 0 ? groups[i - 1].at(-1) : undefined;
    return {
      start,
      end: group[group.length - 1].releasedAt,
      points: group,
      arrivals,
      convergedAt: arrivals.length > 1 ? arrivals[1].firstAt : null,
      revivalAfterDays: previous ? daysBetween(previous.releasedAt, start) : null,
    };
  });
}

/** Group a flat list of Coverage by Case. */
export function groupByCase(points: Array<CoveragePoint>): Map<string, Array<CoveragePoint>> {
  const out = new Map<string, Array<CoveragePoint>>();
  for (const p of points) {
    const list = out.get(p.caseId);
    if (list) list.push(p);
    else out.set(p.caseId, [p]);
  }
  return out;
}

export interface Convergence {
  caseId: string;
  wave: Wave;
  /** Every Wave of the Case, for drawing the full coverage strip. */
  allWaves: Array<Wave>;
}

/**
 * Every Convergence whose converged-at date falls on or after `since`, newest
 * first. Ties break on breadth — more Sources first.
 */
export function convergencesSince(
  points: Array<CoveragePoint>,
  since: string | null,
  windowDays = WINDOW_DAYS,
): Array<Convergence> {
  const out: Array<Convergence> = [];
  for (const [caseId, list] of groupByCase(points)) {
    const all = waves(list, windowDays);
    for (const wave of all) {
      if (wave.convergedAt === null) continue;
      if (since !== null && wave.convergedAt < since) continue;
      out.push({ caseId, wave, allWaves: all });
    }
  }
  return out.sort((a, b) =>
    a.wave.convergedAt === b.wave.convergedAt
      ? b.wave.arrivals.length - a.wave.arrivals.length
      : (a.wave.convergedAt ?? "") < (b.wave.convergedAt ?? "")
        ? 1
        : -1,
  );
}

export interface SourceRecord {
  sourceId: string;
  sourceName: string;
  /** Convergences this Source covered first. */
  led: number;
  /** Convergences this Source joined after the Lead Source. */
  followed: number;
  /** Median Lag when following, in days; null if it never followed. */
  medianLagDays: number | null;
}

function median(values: Array<number>): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

/**
 * Who gets there first. For each Source that took part in any of the given
 * Convergences: how often it led, how often it followed, and how far behind it
 * typically was when it followed.
 *
 * A same-day tie is a real tie, not a lead: two Sources airing the same night
 * are not one following the other, so both count as leading.
 */
export function sourceRecords(convergences: Array<Convergence>): Array<SourceRecord> {
  const records = new Map<string, SourceRecord & { lags: Array<number> }>();
  for (const { wave } of convergences) {
    for (const a of wave.arrivals) {
      const r = records.get(a.sourceId) ?? {
        sourceId: a.sourceId,
        sourceName: a.sourceName,
        led: 0,
        followed: 0,
        medianLagDays: null,
        lags: [],
      };
      if (a.lagDays === 0) r.led++;
      else {
        r.followed++;
        r.lags.push(a.lagDays);
      }
      records.set(a.sourceId, r);
    }
  }
  return [...records.values()]
    .map(({ lags, ...r }) => ({ ...r, medianLagDays: median(lags) }))
    .sort(
      (a, b) =>
        b.led - a.led || a.followed - b.followed || a.sourceName.localeCompare(b.sourceName),
    );
}

/** The briefing periods on offer, in days; null means all time. */
export const PERIODS = { "30d": 30, "90d": 90, "1y": 365, all: null } as const;
export type Period = keyof typeof PERIODS;
export const DEFAULT_PERIOD: Period = "90d";

export function isPeriod(v: unknown): v is Period {
  return typeof v === "string" && Object.hasOwn(PERIODS, v);
}

/** The YYYY-MM-DD a period starts on, counted back from `today`. */
export function periodStart(period: Period, today: string): string | null {
  const days = PERIODS[period];
  if (days === null) return null;
  return new Date((toDay(today) - days) * DAY_MS).toISOString().slice(0, 10);
}

/** "12 days", "5 weeks", "14 months", "3 years" — for lags and quiet spells. */
export function humanDays(days: number): string {
  const d = Math.abs(days);
  if (d === 0) return "same day";
  if (d === 1) return "1 day";
  if (d < 21) return `${d} days`;
  if (d < 90) return `${Math.round(d / 7)} weeks`;
  if (d < 730) return `${Math.round(d / 30.44)} months`;
  return `${Math.round(d / 365.25)} years`;
}

/**
 * The period Broke Wide shows. An explicit choice is honoured as is. With no
 * choice, it is the default window — or, when nothing converged in it, the
 * narrowest wider window that has something, so the page opens on content
 * and says which window it fell back from.
 */
export function effectivePeriod(
  points: Array<CoveragePoint>,
  requested: Period | null,
  today: string,
): { period: Period; fellBackFrom: Period | null } {
  if (requested !== null) return { period: requested, fellBackFrom: null };
  const order = Object.keys(PERIODS) as Array<Period>;
  for (const p of order.slice(order.indexOf(DEFAULT_PERIOD))) {
    if (convergencesSince(points, periodStart(p, today)).length > 0)
      return { period: p, fellBackFrom: p === DEFAULT_PERIOD ? null : DEFAULT_PERIOD };
  }
  return { period: DEFAULT_PERIOD, fellBackFrom: null };
}
