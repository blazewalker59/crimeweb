/**
 * "Tell me when" (ADR-0008): the pure parts — what an alert says, when it
 * may be sent, and how a batch of Hark notifications is planned.
 *
 * Alert copy never spoils. A notification lands on a lock screen, outside
 * the spoiler shield, so it names the Story and the programme and nothing a
 * telling says: no episode titles, no chapter names, no outcomes, no
 * accused. "An ending arrived" says only that one did.
 */
import { redact, sealedCount } from "./spoiler-shield";

export type AlertKind = "new_story" | "new_chapter" | "broke_wide" | "ending";
export type FollowedKind = Exclude<AlertKind, "new_story">;

/** Facts captured when the event is detected; everything copy may use. */
export interface EventPayload {
  caseId: string;
  caseTitle: string;
  location: string | null;
  /** The programme that told it first (new story) or just now (others). */
  sourceName: string | null;
  /** TMDb still path, only when that telling cannot spoil (see detect). */
  stillPath: string | null;
}

export interface AlertCopy {
  title: string;
  body: string;
  summary: string;
  url: string;
  imageUrl: string | null;
}

export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

/**
 * The app's PNG mark, Hark's avatar when there is no safe still. Hark only
 * takes public HTTPS images, so a local (http) origin gets none.
 */
export const appIconUrl = (baseUrl: string): string | null =>
  baseUrl.startsWith("https://") ? `${baseUrl.replace(/\/+$/, "")}/icon-512.png` : null;

/**
 * A Story title fit for a lock screen. Titles are neutral labels ("Murder of
 * Leslie Preer"), but a title carrying an outcome word is replaced: the
 * shield would seal it, so a notification may not show it.
 */
export function safeTitle(title: string): string | null {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t || sealedCount(redact(t, [], "seal")) > 0) return null;
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
}

const storyUrl = (base: string, caseId: string) =>
  `${base.replace(/\/+$/, "")}/stories/${encodeURIComponent(caseId)}`;

export function alertCopy(kind: AlertKind, p: EventPayload, baseUrl: string): AlertCopy {
  const title = safeTitle(p.caseTitle);
  const story = title ?? "a story you follow";
  const source = p.sourceName ?? "a programme";
  const url = storyUrl(baseUrl, p.caseId);
  switch (kind) {
    case "new_story": {
      const name = title ?? "a new story";
      const where = p.location ? ` — ${p.location}` : "";
      return {
        title: "CrimeWeb",
        body: `New story: ${name}${where} · first told by ${source}`,
        summary: `New story: ${name}`,
        url,
        imageUrl: p.stillPath ? `${TMDB_IMAGE_BASE}${p.stillPath}` : null,
      };
    }
    case "new_chapter":
      return {
        title: "CrimeWeb",
        body: `New chapter: ${source} has told more of ${story}.`,
        summary: `New chapter of ${story}`,
        url,
        imageUrl: null,
      };
    case "broke_wide":
      return {
        title: "CrimeWeb",
        body: `${capitalise(story)} broke wide: ${source} picked it up.`,
        summary: `${capitalise(story)} broke wide`,
        url,
        imageUrl: null,
      };
    case "ending":
      return {
        title: "CrimeWeb",
        body: `An ending has arrived for ${story}. The spoiler shield is holding it until you get there.`,
        summary: `An ending has arrived for ${story}`,
        url,
        imageUrl: null,
      };
  }
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One notification standing for several alerts. */
export function digestCopy(
  items: Array<{ kind: AlertKind; payload: EventPayload }>,
  baseUrl: string,
  when: "tonight" | "today" = "tonight",
): AlertCopy {
  const stories = items.filter((i) => i.kind === "new_story");
  const others = items.length - stories.length;
  const titles = [
    ...new Set(items.map((i) => safeTitle(i.payload.caseTitle)).filter((t): t is string => !!t)),
  ];
  const shown = titles.slice(0, 8);
  const more = titles.length - shown.length;
  const head =
    stories.length > 0 && others === 0
      ? `${stories.length} new ${stories.length === 1 ? "story" : "stories"} ${when}`
      : stories.length === 0
        ? `${items.length} updates on stories you follow`
        : `${stories.length} new ${stories.length === 1 ? "story" : "stories"} and ${others} ${
            others === 1 ? "update" : "updates"
          } ${when}`;
  const base = baseUrl.replace(/\/+$/, "");
  return {
    title: "CrimeWeb",
    body: `${head}: ${shown.join(" · ")}${more > 0 ? ` … and ${more} more` : ""}`,
    summary: head,
    url: stories.length > 0 && others === 0 ? `${base}/stories` : `${base}/`,
    imageUrl: null,
  };
}

// ── Quiet hours ──────────────────────────────────────────────────────────────

export interface QuietHours {
  /** Minutes after local midnight; null for none. */
  start: number | null;
  end: number | null;
  timeZone: string | null;
}

/** Minutes after local midnight in `timeZone` (UTC if unknown or invalid). */
export function localMinutes(now: Date, timeZone: string | null): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone ?? "UTC",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return h * 60 + m;
  } catch {
    return now.getUTCHours() * 60 + now.getUTCMinutes();
  }
}

/** Whether `now` falls in the quiet window, which may wrap past midnight. */
export function isQuiet(now: Date, q: QuietHours): boolean {
  if (q.start === null || q.end === null || q.start === q.end) return false;
  const t = localMinutes(now, q.timeZone);
  return q.start < q.end ? t >= q.start && t < q.end : t >= q.start || t < q.end;
}

export const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

// ── Hark batching ────────────────────────────────────────────────────────────

/**
 * Limits on the owner's Hark channel. Ingest can mint hundreds of Stories
 * in a backfill; these keep that to a couple of digests a day.
 */
export const HARK_LIMITS = {
  /** Individual notifications per cron run; the rest roll into a digest. */
  perRun: 3,
  /** Individual notifications per UTC day. */
  individualPerDay: 10,
  /** Digests per UTC day, and the minimum gap between two. */
  digestsPerDay: 2,
  digestGapHours: 6,
  /** A pending alert older than this is dropped rather than sent late. */
  maxAgeDays: 7,
} as const;

export interface HarkPending {
  deliveryId: string;
  kind: AlertKind;
  /** Aired within the fortnight: eligible to go out on its own. */
  fresh: boolean;
  detectedAt: number;
}

export interface HarkPlan {
  individual: Array<string>;
  digest: Array<string>;
}

/**
 * Which pending alerts go out on their own now, and which wait for a digest.
 * Backfill (stale air dates) and digest-only mode never go out alone; fresh
 * alerts do, oldest first, up to the per-run and daily caps; everything else
 * joins the digest, if one is due.
 */
export function planHark(
  pending: Array<HarkPending>,
  opts: {
    digestOnly: boolean;
    individualSentToday: number;
    digestsSentToday: number;
    lastDigestAt: number | null;
    now: number;
  },
): HarkPlan {
  const sorted = [...pending].sort((a, b) => a.detectedAt - b.detectedAt);
  const room = opts.digestOnly
    ? 0
    : Math.max(
        0,
        Math.min(HARK_LIMITS.perRun, HARK_LIMITS.individualPerDay - opts.individualSentToday),
      );
  const individual = sorted
    .filter((p) => p.fresh)
    .slice(0, room)
    .map((p) => p.deliveryId);
  const chosen = new Set(individual);
  const rest = sorted.filter((p) => !chosen.has(p.deliveryId)).map((p) => p.deliveryId);
  const digestDue =
    rest.length > 0 &&
    opts.digestsSentToday < HARK_LIMITS.digestsPerDay &&
    (opts.lastDigestAt === null ||
      opts.now - opts.lastDigestAt >= HARK_LIMITS.digestGapHours * 3600_000);
  return { individual, digest: digestDue ? rest : [] };
}

/** Never print a webhook URL: its path is the credential. */
export function redactUrl(text: string): string {
  return text.replace(/https?:\/\/[^\s"']+/g, (u) => {
    try {
      return `${new URL(u).origin}/…`;
    } catch {
      return "[url]";
    }
  });
}
