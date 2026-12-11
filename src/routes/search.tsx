import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import type { EpisodeHit } from "@/server/coverage-data";
import { CoverageBadge, CoverageList } from "@/components/Coverage";
import { Program } from "@/components/Program";
import { Stamp } from "@/components/broadcast";
import { EmptyState } from "@/components/common";
import { formatDate } from "@/lib/dates";
import { currentUser } from "@/server/auth";
import { search } from "@/server/coverage";

export const Route = createFileRoute("/search")({
  // The router parses numeric-looking params as numbers (`?q=1988`), so
  // coerce rather than cast.
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s.q === "string" || typeof s.q === "number" ? String(s.q) : "",
  }),
  beforeLoad: async () => {
    if (!(await currentUser())) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search: s }) => ({ q: s.q }),
  loader: async ({ deps }) =>
    deps.q ? await search({ data: deps.q }) : { cases: [], episodes: [] },
  head: () => ({ meta: [{ title: "Search — CrimeWeb" }] }),
  component: SearchPage,
});

function EpisodeResult({ m }: { m: EpisodeHit }) {
  const [open, setOpen] = useState(false);
  const panel = `s-${m.mediaId}-${m.caseId ?? "none"}`;
  return (
    <li className="entry">
      <div className="entry-meta">
        <Program name={m.sourceName} />
        <span className="when">{formatDate(m.releasedAt)}</span>
      </div>
      <h3 className="entry-title">{m.title}</h3>
      {m.caseId && m.caseTitle && m.coverage ? (
        <>
          <p className="entry-case">
            <Link to="/case/$caseId" params={{ caseId: m.caseId }}>
              {m.caseTitle}
            </Link>
          </p>
          <CoverageBadge
            coverage={m.coverage}
            open={open}
            onToggle={() => setOpen((o) => !o)}
            controls={panel}
          />
          {open && <CoverageList id={panel} coverage={m.coverage} caseId={m.caseId} />}
        </>
      ) : (
        <p className="entry-note">Not linked to a case.</p>
      )}
    </li>
  );
}

const years = (first: string | null, last: string | null) =>
  first
    ? ` · ${first.slice(0, 4)}${last && last.slice(0, 4) !== first.slice(0, 4) ? `–${last.slice(0, 4)}` : ""}`
    : "";

function SearchPage() {
  const { q } = Route.useSearch();
  const { cases, episodes } = Route.useLoaderData();
  const navigate = Route.useNavigate();

  return (
    <div className="wrap">
      <div className="column">
        <header className="page-head">
          <p className="kicker">The archive</p>
          <h1 className="page-title">Search</h1>
        </header>
        <form
          role="search"
          className="mt-6 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("q");
            void navigate({ search: { q: String(value ?? "") } });
          }}
        >
          <label htmlFor="q" className="sr-only">
            Search cases and episodes
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="A name, a place, an episode title…"
            className="field"
          />
          <button className="btn btn-primary min-h-11">Search</button>
        </form>

        {!q && (
          <p className="fine">
            Cases by name, place or person; episodes by title. Every program, every year.
          </p>
        )}

        {q && cases.length === 0 && episodes.length === 0 && (
          <EmptyState title={`Nothing matched “${q}”`} slate="No results">
            Try a surname, a town, or fewer words.
          </EmptyState>
        )}

        {cases.length > 0 && (
          <section aria-labelledby="cases-h">
            <div className="section-head">
              <h2 id="cases-h" className="section-title">
                Cases
              </h2>
              <span className="count">{cases.length}</span>
            </div>
            <ul className="entries">
              {cases.map((c) => (
                <li key={c.id} className="entry">
                  <h3 className="entry-title mt-0">
                    <Link to="/case/$caseId" params={{ caseId: c.id }} className="link">
                      {c.title}
                    </Link>
                    {(c.location || c.occurredYear) && (
                      <span className="where text-sm font-normal">
                        {" "}
                        · {[c.location, c.occurredYear].filter(Boolean).join(", ")}
                      </span>
                    )}
                  </h3>
                  <div className="cov mt-2.5">
                    {c.tellings === 0 ? (
                      <span className="cov-more">No confirmed coverage yet</span>
                    ) : (
                      <>
                        {c.tellings > 1 ? (
                          <Stamp size="sm">
                            Covered {c.tellings} times{years(c.firstDate, c.lastDate)}
                          </Stamp>
                        ) : (
                          <span className="first-stamp stamp-sm">
                            Covered once{years(c.firstDate, c.lastDate)}
                          </span>
                        )}
                        {c.programs.slice(0, 4).map((p) => (
                          <span key={p} className="cov-chip">
                            {p}
                          </span>
                        ))}
                        {c.programs.length > 4 && (
                          <span className="cov-more">+{c.programs.length - 4}</span>
                        )}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {episodes.length > 0 && (
          <section aria-labelledby="episodes-h">
            <div className="section-head">
              <h2 id="episodes-h" className="section-title">
                Episodes
              </h2>
              <span className="count">{episodes.length}</span>
            </div>
            <ul className="entries">
              {episodes.map((m) => (
                <EpisodeResult key={`${m.mediaId}-${m.caseId ?? ""}`} m={m} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
