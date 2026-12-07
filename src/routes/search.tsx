import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Search as SearchIcon } from "lucide-react";
import { currentUser } from "@/server/auth";
import { search } from "@/server/search";

export const Route = createFileRoute("/search")({
  // The router parses numeric-looking params as numbers (`?q=1988`), so
  // coerce rather than cast.
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s.q === "string" || typeof s.q === "number" ? String(s.q) : "",
  }),
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search: s }) => ({ q: s.q }),
  loader: async ({ deps }) => (deps.q ? await search({ data: deps.q }) : { cases: [], media: [] }),
  head: () => ({ meta: [{ title: "Find — CrimeWeb" }] }),
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  const { cases, media } = Route.useLoaderData();
  const navigate = Route.useNavigate();

  return (
    <div className="mx-auto max-w-3xl px-[18px] pt-12 sm:px-10">
      <div className="label label-sodium">Find</div>
      <h1 className="display mt-3 text-[44px] sm:text-[64px]">Find a story.</h1>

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
          Search stories and tellings
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={q}
          placeholder="A story, a name, an episode…"
          className="min-h-11 min-w-0 flex-1 border border-line-2 bg-ink-2 px-3.5 py-2 font-serif text-lg text-bone placeholder:text-bone-3 placeholder:italic"
        />
        <button className="btn btn-sodium">
          <SearchIcon className="h-4 w-4" aria-hidden /> Search
        </button>
      </form>

      {q && cases.length === 0 && media.length === 0 && (
        <p className="narrator mt-10 text-lg">Nothing matched “{q}”. Not yet, anyway.</p>
      )}

      {cases.length > 0 && (
        <section className="mt-8">
          <h2 className="display border-b border-line pb-3 text-[26px]">
            Stories <span className="label align-middle">{cases.length}</span>
          </h2>
          <ul className="mt-1 list-none divide-y divide-line p-0">
            {cases.map((c) => (
              <li key={c.id} className="py-3.5">
                <Link
                  to="/stories/$caseId"
                  params={{ caseId: c.id }}
                  className="font-display text-xl hover:text-sodium-2"
                >
                  {c.displayTitle}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-bone-3">
                  {c.location && <span>{c.location}</span>}
                  <span>
                    {c.sourceCount90d} programme{c.sourceCount90d === 1 ? "" : "s"} in the last 90
                    days
                  </span>
                  {c.isProvisional && <span className="tag tag-sodium">Provisional</span>}
                </div>
                {c.summary && <p className="mt-1 text-sm text-bone-2">{c.summary}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {media.length > 0 && (
        <section className="mt-8">
          <h2 className="display border-b border-line pb-3 text-[26px]">
            Tellings <span className="label align-middle">{media.length}</span>
          </h2>
          <ul className="mt-1 list-none divide-y divide-line p-0">
            {media.map((m) => (
              <li key={m.id} className="py-3.5">
                <div className="flex flex-wrap items-baseline gap-2 text-xs text-bone-3">
                  <span className="src">{m.sourceName}</span>
                  {m.releasedAt && <span className="tabular-nums">{m.releasedAt}</span>}
                </div>
                <p className="m-0 font-serif text-lg">{m.title}</p>
                {m.caseId && m.caseTitle && (
                  <Link
                    to="/stories/$caseId"
                    params={{ caseId: m.caseId }}
                    className="text-sm text-bone-2 underline decoration-line-2 underline-offset-2 hover:text-bone"
                  >
                    {m.caseTitle}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-12 text-xs text-bone-3">
        Search runs over published titles and synopses as-is; the spoiler shield guards stories, the
        shelf and the Reel.{" "}
        <Link to="/" className="text-bone-2 hover:text-bone">
          ← Now Following
        </Link>
      </p>
    </div>
  );
}
