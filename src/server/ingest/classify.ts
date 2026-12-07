/**
 * Pure source-classification and ingest-policy helpers — no I/O, no bindings.
 *
 * Split out from discover/refresh/extract for the same reason parse.ts is:
 * vitest runs in node, where `cloudflare:workers` cannot resolve, and these
 * are the decisions most worth pinning with recorded fixtures.
 *
 * Two jobs:
 *  1. GUARDRAILS — deciding whether something TMDb discovery returned is true
 *     crime at all. Keyword and genre tags pull in scripted dramatisations
 *     (Monsters, The Staircase 2022), air-disaster reconstructions (Mayday) and
 *     paranormal series, and TMDb's `type` field is unreliable (American
 *     Justice, The FBI Files and Unsolved Mysteries 2020 are all typed
 *     "Scripted"). So the Documentary GENRE is required, disqualifying genres
 *     and subjects reject, and the text must read as crime.
 *  2. SCOPE AND POLICY — how a Source's items map onto Cases (ADR-0005), which
 *     seasons a refresh walks, and how a docuseries is put to the model.
 */

import { DEFAULT_WINDOW_DAYS } from "./catalogue";
import type { Backfill, CaseScope, SourceKind } from "./catalogue";

// ── TMDb shapes (only the fields we read) ───────────────────────────────────

export interface DiscoverResult {
  id: number;
  name?: string;
  title?: string;
  overview: string | null;
  first_air_date?: string;
  release_date?: string;
  genre_ids?: Array<number>;
  original_language?: string;
  adult?: boolean;
  backdrop_path: string | null;
}

export interface ShowDetails {
  id: number;
  name: string;
  overview: string | null;
  type?: string | null;
  status?: string | null;
  original_language?: string;
  genres?: Array<{ id: number; name?: string }>;
  networks?: Array<{ id: number; name?: string }>;
  number_of_episodes?: number | null;
  seasons?: Array<{
    season_number: number;
    episode_count?: number | null;
    air_date?: string | null;
  }>;
}

// ── Guardrails ──────────────────────────────────────────────────────────────

export const GENRE = {
  documentary: 99,
  crime: 80,
  drama: 18,
  animation: 16,
  comedy: 35,
  family: 10751,
  kids: 10762,
  sciFiFantasyTv: 10765,
  actionAdventureTv: 10759,
  soap: 10766,
  talk: 10767,
  fantasy: 14,
  sciFi: 878,
  horror: 27,
  music: 10402,
} as const;

/** Genres that disqualify regardless of anything else. True crime documentary
 *  is never animated, a comedy, for kids, or science fiction. */
const DISQUALIFYING_GENRES = new Set<number>([
  GENRE.animation,
  GENRE.comedy,
  GENRE.family,
  GENRE.kids,
  GENRE.sciFiFantasyTv,
  GENRE.actionAdventureTv,
  GENRE.soap,
  GENRE.talk,
  GENRE.fantasy,
  GENRE.sciFi,
  GENRE.horror,
  GENRE.music,
]);

/**
 * Hand-reviewed TMDb ids that pass the genre and text screens but are not
 * true crime. Keyed `tv/<id>` or `movie/<id>` — the two id spaces overlap.
 */
export const DISCOVERY_DENYLIST: ReadonlyMap<string, string> = new Map([
  // Documentary + Drama + Crime, top of `with_genres=99,80` by popularity, and
  // its overview reads as an investigation. It is air-crash reconstructions.
  ["tv/90", "Mayday — air-disaster reconstructions"],
]);

/** Crime vocabulary. One hit in title + overview is required. */
const CRIME_TERMS =
  /\b(murder\w*|kill(?:er|ers|ing|ings|ed)?|homicid\w*|crimes?|criminal\w*|investigat\w*|detectives?|disappear\w*|vanish\w*|missing|kidnap\w*|abduct\w*|fraud\w*|scam\w*|con ?m[ae]n|swindl\w*|cults?|trials?|convict\w*|prison\w*|death row|serial|manhunt|shooting|stabb\w*|strangl\w*|poison\w*|assault\w*|abuse\w*|cold case|unsolved|suspects?|police|slain|slaying|bomb\w*|robber\w*|heist|arson|exonerat\w*|wrongful\w*|confess\w*|accused)\b/i;

/** Subjects that look investigative but are not crime. Any hit rejects. */
const OFF_TOPIC_TERMS =
  /\b(air (?:crash|disaster)s?|plane crash\w*|aviation|paranormal|ghosts?|haunt\w*|ufos?|alien abduct\w*|bigfoot|cryptid\w*|wildlife|recipes?|cooking|makeover|sitcom)\b/i;

export type ScreenVerdict = { accept: true } | { accept: false; reason: string };

const reject = (reason: string): ScreenVerdict => ({ accept: false, reason });

/**
 * First-pass screen over a `/discover` result: cheap, needs no extra request.
 * Reasons are stable strings so a run can tally them.
 */
export function screenDiscoverResult(
  r: DiscoverResult,
  media: "tv" | "movie",
  today: string,
): ScreenVerdict {
  if (DISCOVERY_DENYLIST.has(`${media}/${r.id}`)) return reject("denylisted");
  if (r.adult) return reject("adult");

  const genres = r.genre_ids ?? [];
  if (!genres.includes(GENRE.documentary)) return reject("not a documentary");
  if (genres.some((g) => DISQUALIFYING_GENRES.has(g))) return reject("disqualifying genre");

  // The product, its users and the extraction prompt are English-language;
  // a foreign-language title usually has no English overview to extract from.
  if (r.original_language && r.original_language !== "en") return reject("not English-language");

  const overview = (r.overview ?? "").trim();
  if (overview.length === 0) return reject("no overview");

  const date = media === "tv" ? r.first_air_date : r.release_date;
  if (!date) return reject("no release date");
  if (date > today) return reject("unreleased");

  const text = `${r.name ?? r.title ?? ""} ${overview}`;
  if (OFF_TOPIC_TERMS.test(text)) return reject("off-topic subject");
  if (!CRIME_TERMS.test(text)) return reject("no crime vocabulary");

  return { accept: true };
}

/**
 * Second-pass check over full show details (fetched only for candidates that
 * passed the screen and are new). Details carry the full genre list and the
 * episode count, which `/discover` does not.
 */
export function screenShowDetails(d: ShowDetails): ScreenVerdict {
  const genres = (d.genres ?? []).map((g) => g.id);
  if (!genres.includes(GENRE.documentary)) return reject("not a documentary");
  if (genres.some((g) => DISQUALIFYING_GENRES.has(g))) return reject("disqualifying genre");
  if ((d.number_of_episodes ?? 0) === 0) return reject("no episodes");
  const text = `${d.name} ${d.overview ?? ""}`;
  if (OFF_TOPIC_TERMS.test(text)) return reject("off-topic subject");
  if (!CRIME_TERMS.test(text)) return reject("no crime vocabulary");
  return { accept: true };
}

// ── Scope ───────────────────────────────────────────────────────────────────

/** Overview phrasing that marks an anthology — a different case each time. */
const ANTHOLOGY_TERMS =
  /\b(each (?:episode|hour|week|installment)|every episode|anthology|stories|cases|series of|these are the|true stories)\b/i;

/** At or under this many episodes, a one-season documentary is read as a
 *  single story. The longest verified single-case one-season docuseries is
 *  The Madeleine McCann series at 8. */
const SINGLE_STORY_MAX_EPISODES = 8;

/**
 * Case scope for a DISCOVERED show. Conservative: `series` only on strong
 * evidence, because a wrong `series` folds an anthology's distinct cases into
 * one, while a wrong `episode` only costs extra model calls and leaves
 * name-matching to join the episodes. Curated entries override this.
 */
export function inferCaseScope(d: ShowDetails): CaseScope {
  const seasons = (d.seasons ?? []).filter((s) => s.season_number > 0);
  if (seasons.length !== 1) return "episode";
  if (ANTHOLOGY_TERMS.test(d.overview ?? "")) return "episode";
  if (d.type === "Miniseries") return "series";
  const episodes = seasons[0]?.episode_count ?? d.number_of_episodes ?? 0;
  if (d.type === "Documentary" && episodes > 0 && episodes <= SINGLE_STORY_MAX_EPISODES) {
    return "series";
  }
  return "episode";
}

/** TMDb network ids of streaming services (originals live on these). */
const STREAMER_NETWORKS = new Set([213, 453, 1024, 2552, 3186, 3353, 4330]);

export function inferKind(d: ShowDetails): SourceKind {
  return (d.networks ?? []).some((n) => STREAMER_NETWORKS.has(n.id)) ? "streamer" : "network";
}

// ── Refresh policy ──────────────────────────────────────────────────────────

const ENDED = new Set(["Ended", "Canceled"]);

/** An ended Source is re-walked this often, not daily: it rarely changes, and
 *  the occasional walk still catches late-added episodes and metadata fixes. */
export const ENDED_RECHECK_DAYS = 30;

export function isEnded(status: string | null | undefined): boolean {
  return status != null && ENDED.has(status);
}

/** Whether a Source is due a refresh walk today. */
export function isDue(
  source: { tmdbStatus: string | null; refreshedAt: Date | null },
  now: Date,
): boolean {
  if (source.refreshedAt === null) return true;
  if (!isEnded(source.tmdbStatus)) return true;
  return now.getTime() - source.refreshedAt.getTime() >= ENDED_RECHECK_DAYS * 86400_000;
}

export interface RefreshPolicy {
  caseScope: CaseScope;
  backfill: Backfill;
  /** False on a Source's first walk. */
  walkedBefore: boolean;
}

/** Default backfill for a Source not in the curated catalogue. */
export function defaultBackfill(scope: CaseScope): Backfill {
  return scope === "episode" ? DEFAULT_WINDOW_DAYS : "all";
}

/**
 * Season numbers to fetch, newest first. A first walk with a full backfill
 * takes every season; after that only the newest two, which is where new
 * episodes appear. Season 0 ("Specials") is never walked: it mixes recaps,
 * promos and reunion specials into the Case.
 */
export function seasonsToWalk(policy: RefreshPolicy, seasonNumbers: Array<number>): Array<number> {
  const real = [...new Set(seasonNumbers.filter((n) => n > 0))].sort((a, b) => a - b);
  const full = policy.caseScope !== "episode" || policy.backfill === "all";
  const take = !policy.walkedBefore && full ? real.length : policy.walkedBefore ? 2 : 3;
  return real.slice(-take).reverse();
}

/** Earliest air date to ingest, or null for no limit. */
export function windowCutoff(policy: RefreshPolicy, now: Date): Date | null {
  if (policy.caseScope !== "episode" || policy.backfill === "all") return null;
  return new Date(now.getTime() - policy.backfill * 86400_000);
}

// ── Extraction helpers ──────────────────────────────────────────────────────

/**
 * Titles that carry no identity — "Episode 3", "Part 2", "Chapter 1". Two of
 * these in one Source are different episodes, not within-source duplicates.
 */
export function isGenericTitle(title: string): boolean {
  return /^\s*(episode|ep\.?|part|chapter|hour|night|volume|vol\.?)\s*[\divxlc]+\s*$/i.test(title);
}

/** The group a series- or season-scope item resolves with. */
export function groupKey(
  sourceId: string,
  scope: CaseScope,
  seasonNumber: number | null,
): string | null {
  if (scope === "series") return `grp_${sourceId}`;
  if (scope === "season") return `grp_${sourceId}_s${seasonNumber ?? 0}`;
  return null;
}

/** Cap on what one docuseries prompt carries; ~1.5k tokens. */
const GROUP_PROMPT_CHARS = 6000;

/**
 * Title and overview for a series- or season-level extraction. The model sees
 * the whole docuseries at once — series overview, then each episode — because
 * a single episode of a docuseries ("Chapter 3: Plan to Fail") rarely names
 * anyone, while the series as a whole always does.
 */
export function groupPrompt(
  sourceName: string,
  sourceOverview: string | null,
  episodes: Array<{ title: string; overview: string | null; seasonNumber: number | null }>,
  seasonNumber: number | null = null,
): { title: string; overview: string } {
  const title = seasonNumber === null ? sourceName : `${sourceName} (season ${seasonNumber})`;
  const lines = [
    "This is a documentary series about ONE criminal case. Describe that case.",
    sourceOverview ? `Series overview: ${sourceOverview}` : "",
    "Episodes:",
  ].filter(Boolean);
  let text = lines.join("\n");
  for (const [i, ep] of episodes.entries()) {
    const line = `\n${i + 1}. ${ep.title}${ep.overview ? `: ${ep.overview}` : ""}`;
    if (text.length + line.length > GROUP_PROMPT_CHARS) break;
    text += line;
  }
  return { title, overview: text };
}
