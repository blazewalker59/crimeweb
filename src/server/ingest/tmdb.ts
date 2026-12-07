/**
 * Minimal TMDb client for ingest.
 *
 * Deliberate choices, from docs/research/tmdb-discovery-surface.md:
 *
 * 1. **No fixed throttle, but a BUDGET.** v1 slept between requests for a rate
 *    limit TMDb disabled in December 2019; the real ceiling is ~40 req/s and
 *    sequential awaits run at ~6. What does need bounding is the number of
 *    requests per cron run — the Worker's subrequest limit, and courtesy — so
 *    every call spends from a `TmdbBudget`, and a caller that exhausts it
 *    stops cleanly and resumes next run.
 * 2. **429 and 5xx are retried with backoff**, honouring `Retry-After` when
 *    TMDb sends one (it currently sends no rate-limit headers at all).
 * 3. **Assert on payload shape, not HTTP status.** TMDb endpoints — `/discover`
 *    especially — fail open: invalid parameters return HTTP 200 with
 *    plausible-looking data. A 200 is not evidence the query did what we asked.
 */

import type { ShowDetails } from "./classify";

const BASE = "https://api.themoviedb.org/3";

export interface TmdbEpisode {
  id: number;
  name: string;
  overview: string | null;
  air_date: string | null;
  season_number: number;
  episode_number: number;
  still_path: string | null;
}

export interface MovieDetails {
  id: number;
  title: string;
  overview: string | null;
  release_date: string | null;
  backdrop_path: string | null;
  genres?: Array<{ id: number; name?: string }>;
}

export class TmdbError extends Error {}

/** Thrown when a run has spent its request budget. Not an error condition:
 *  the caller stops and the next cron run carries on. */
export class BudgetExhausted extends Error {
  constructor() {
    super("TMDb request budget for this run is spent");
  }
}

export class TmdbBudget {
  used = 0;
  constructor(readonly limit: number) {}
  get remaining() {
    return this.limit - this.used;
  }
  spend() {
    if (this.used >= this.limit) throw new BudgetExhausted();
    this.used++;
  }
}

export interface TmdbClientOptions {
  budget?: TmdbBudget;
  /** Injected in tests so backoff does not actually wait. */
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class TmdbClient {
  readonly budget: TmdbBudget;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly maxAttempts: number;

  constructor(
    private readonly apiKey: string,
    opts: TmdbClientOptions = {},
  ) {
    this.budget = opts.budget ?? new TmdbBudget(Number.POSITIVE_INFINITY);
    this.sleep = opts.sleep ?? realSleep;
    this.maxAttempts = opts.maxAttempts ?? 3;
  }

  async get<T>(path: string): Promise<T> {
    const sep = path.includes("?") ? "&" : "?";
    const url = `${BASE}${path}${sep}api_key=${this.apiKey}`;
    for (let attempt = 1; ; attempt++) {
      // Every attempt is a real request, so retries spend budget too.
      this.budget.spend();
      const res = await fetch(url);
      if (res.ok) return (await res.json()) as T;

      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= this.maxAttempts) {
        throw new TmdbError(`TMDb ${res.status} for ${path}`);
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      const wait =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter, 30) * 1000
          : 1000 * 2 ** (attempt - 1);
      await res.body?.cancel();
      await this.sleep(wait);
    }
  }

  /** Full show details. Throws if TMDb returns no seasons — a 200 with an
   *  empty payload means our show id is wrong, not that the show is empty. */
  async showDetails(showId: number): Promise<ShowDetails> {
    const show = await this.get<ShowDetails>(`/tv/${showId}`);
    const seasons = (show.seasons ?? []).filter((s) => s.season_number > 0);
    if (seasons.length === 0) {
      throw new TmdbError(`Show ${showId} returned no seasons — check the show id`);
    }
    return show;
  }

  async seasonEpisodes(showId: number, seasonNumber: number): Promise<Array<TmdbEpisode>> {
    const season = await this.get<{ episodes?: Array<TmdbEpisode> }>(
      `/tv/${showId}/season/${seasonNumber}`,
    );
    return season.episodes ?? [];
  }

  async movieDetails(movieId: number): Promise<MovieDetails> {
    const movie = await this.get<MovieDetails>(`/movie/${movieId}`);
    if (typeof movie.title !== "string" || movie.title.length === 0) {
      throw new TmdbError(`Movie ${movieId} returned no title — check the movie id`);
    }
    return movie;
  }
}
