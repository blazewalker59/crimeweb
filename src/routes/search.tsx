import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import type { EpisodeHit } from "@/server/coverage-data";
import { CoverageBadge, CoverageList } from "@/components/Coverage";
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
    <li className="py-3.5">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className="font-semibold tracking-wide text-zinc-900 uppercase">{m.sourceName}</span>
        <span className="text-zinc-500 tabular-nums">{formatDate(m.releasedAt)}</span>
      </div>
      <p className="m-0 mt-0.5 font-semibold">{m.title}</p>
      {m.caseId && m.caseTitle && m.coverage ? (
        <>
          <Link
            to="/case/$caseId"
            params={{ caseId: m.caseId }}
            className="text-sm text-zinc-700 underline decoration-zinc-300 underline-offset-2 hover:decoration-zinc-600"
          >
            {m.caseTitle}
          </Link>
          <div className="mt-1.5">
            <CoverageBadge
              coverage={m.coverage}
              open={open}
              onToggle={() => setOpen((o) => !o)}
              controls={panel}
            />
          </div>
          {open && <CoverageList id={panel} coverage={m.coverage} caseId={m.caseId} />}
        </>
      ) : (
        <p className="m-0 text-sm text-zinc-500 italic">Not linked to a case.</p>
      )}
    </li>
  );
}

function SearchPage() {
  const { q } = Route.useSearch();
  const { cases, episodes } = Route.useLoaderData();
  const navigate = Route.useNavigate();

  return (
    <div className="mx-auto max-w-3xl px-4 pt-5">
      <h1 className="m-0 text-2xl font-bold tracking-tight">Search</h1>
      <form
        role="search"
        className="mt-3 flex gap-2"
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
          className="min-h-10 min-w-0 flex-1 rounded-md border border-zinc-300 px-3 text-base placeholder:text-zinc-400"
        />
        <button className="btn btn-primary">Search</button>
      </form>

      {q && cases.length === 0 && episodes.length === 0 && (
        <p className="mt-8 text-zinc-600">Nothing matched “{q}”.</p>
      )}

      {cases.length > 0 && (
        <section className="mt-6">
          <h2 className="m-0 border-b border-zinc-200 pb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            Cases · {cases.length}
          </h2>
          <ul className="m-0 list-none divide-y divide-zinc-100 p-0">
            {cases.map((c) => (
              <li key={c.id} className="py-3">
                <Link
                  to="/case/$caseId"
                  params={{ caseId: c.id }}
                  className="font-semibold hover:underline"
                >
                  {c.title}
                </Link>
                {(c.location || c.occurredYear) && (
                  <span className="text-sm text-zinc-500">
                    {" "}
                    · {[c.location, c.occurredYear].filter(Boolean).join(", ")}
                  </span>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {c.tellings === 0 ? (
                    <span className="text-xs text-zinc-500">No confirmed coverage yet</span>
                  ) : (
                    <>
                      <span
                        className={`chip ${
                          c.tellings > 1
                            ? "border-before/30 bg-before-bg text-before"
                            : "border-first/30 bg-first-bg text-first"
                        }`}
                      >
                        {c.tellings > 1 ? `Covered ${c.tellings} times` : "Covered once"}
                        {c.firstDate &&
                          ` · ${c.firstDate.slice(0, 4)}${
                            c.lastDate && c.lastDate.slice(0, 4) !== c.firstDate.slice(0, 4)
                              ? `–${c.lastDate.slice(0, 4)}`
                              : ""
                          }`}
                      </span>
                      {c.programs.slice(0, 4).map((p) => (
                        <span key={p} className="chip border-zinc-200 bg-zinc-50 text-zinc-700">
                          {p}
                        </span>
                      ))}
                      {c.programs.length > 4 && (
                        <span className="text-xs text-zinc-500">+{c.programs.length - 4}</span>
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
        <section className="mt-6">
          <h2 className="m-0 border-b border-zinc-200 pb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            Episodes · {episodes.length}
          </h2>
          <ul className="m-0 list-none divide-y divide-zinc-100 p-0">
            {episodes.map((m) => (
              <EpisodeResult key={`${m.mediaId}-${m.caseId ?? ""}`} m={m} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
