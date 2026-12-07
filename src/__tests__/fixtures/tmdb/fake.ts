import discoverFixture from "./discover.json";
import moviesFixture from "./movies.json";
import seasonsFixture from "./seasons.json";
import showsFixture from "./shows.json";

/**
 * A fake TMDb, served from the fixtures in this directory. Install it with
 * `vi.spyOn(globalThis, "fetch").mockImplementation(fake.fetch)`; every
 * request is logged in `fake.calls` (path + query, api_key stripped) so tests
 * can assert on how many requests a run spent and on what.
 *
 * Unknown paths return 404, which is what TMDb does for a bad id.
 */
export interface FakeTmdb {
  fetch: (input: RequestInfo | URL) => Promise<Response>;
  calls: Array<string>;
  /** Make the next N requests for a path prefix answer with this status. */
  failNext: (
    pathPrefix: string,
    status: number,
    times?: number,
    headers?: Record<string, string>,
  ) => void;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

export function fakeTmdb(
  overrides: {
    shows?: Record<string, unknown>;
    seasons?: Record<string, unknown>;
    discover?: { tv?: Array<unknown>; movie?: Array<unknown> };
  } = {},
): FakeTmdb {
  const shows: Record<string, unknown> = { ...showsFixture, ...overrides.shows };
  const seasons: Record<string, unknown> = { ...seasonsFixture, ...overrides.seasons };
  const discover = { ...discoverFixture, ...overrides.discover };
  const movies: Record<string, unknown> = moviesFixture;
  const calls: Array<string> = [];
  const failures: Array<{
    prefix: string;
    status: number;
    left: number;
    headers: Record<string, string>;
  }> = [];

  return {
    calls,
    failNext(prefix, status, times = 1, headers = {}) {
      failures.push({ prefix, status, left: times, headers });
    },
    fetch: (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      url.searchParams.delete("api_key");
      const path = url.pathname.replace(/^\/3/, "");
      calls.push(`${path}${url.search}`);

      const failure = failures.find((f) => f.left > 0 && path.startsWith(f.prefix));
      if (failure) {
        failure.left--;
        return Promise.resolve(
          json({ status_message: "fake failure" }, failure.status, failure.headers),
        );
      }

      let m: RegExpMatchArray | null;
      if ((m = path.match(/^\/discover\/(tv|movie)$/))) {
        const page = Number(url.searchParams.get("page") ?? "1");
        const results = page === 1 ? (discover[m[1] as "tv" | "movie"] ?? []) : [];
        return Promise.resolve(json({ page, results, total_results: results.length }));
      }
      if ((m = path.match(/^\/tv\/(\d+)\/season\/(\d+)$/))) {
        const eps = seasons[`${m[1]}/${m[2]}`];
        return Promise.resolve(eps ? json({ episodes: eps }) : json({}, 404));
      }
      if ((m = path.match(/^\/tv\/(\d+)$/))) {
        const show = shows[m[1]!];
        return Promise.resolve(show ? json(show) : json({}, 404));
      }
      if ((m = path.match(/^\/movie\/(\d+)$/))) {
        const movie = movies[m[1]!];
        return Promise.resolve(movie ? json(movie) : json({}, 404));
      }
      return Promise.resolve(json({}, 404));
    },
  };
}
