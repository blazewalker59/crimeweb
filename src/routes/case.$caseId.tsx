/**
 * A case: every telling of it across every program, newest first, each
 * marked as the first coverage, a program new to the case, or a revisit.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import type { CaseEntry, CaseOverview } from "@/lib/coverage";
import { Loading } from "@/components/common";
import { Program } from "@/components/Program";
import { Exhibit, Stamp } from "@/components/broadcast";
import { formatDate } from "@/lib/dates";
import { currentUser } from "@/server/auth";
import { getCase } from "@/server/coverage";

export const Route = createFileRoute("/case/$caseId")({
  beforeLoad: async () => {
    if (!(await currentUser())) throw redirect({ to: "/signin" });
  },
  loader: async ({ params }) => {
    const { page, redirectTo } = await getCase({ data: params.caseId });
    // A merged-away case lives on as its survivor, so old links keep working.
    if (redirectTo) throw redirect({ to: "/case/$caseId", params: { caseId: redirectTo } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.title} — CrimeWeb` : "Case — CrimeWeb" }],
  }),
  pendingComponent: () => <Loading />,
  component: CasePage,
});

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function Note({ e }: { e: CaseEntry }) {
  if (e.proposed)
    return (
      <span className="tag tag-muted" title="Awaiting review in Fix">
        Unconfirmed match
      </span>
    );
  if (e.note === "first") return <span className="tag">First coverage</span>;
  if (e.note === "revisit")
    return (
      <span className="tag tag-same">
        <span aria-hidden>↻</span> Same program, {ordinal(e.ordinal ?? 2)} time
      </span>
    );
  if (e.note === "new-program")
    return <span className="tag tag-before">New program, covered before</span>;
  return null;
}

function Entry({ e, synopses }: { e: CaseEntry; synopses: Record<string, string | null> }) {
  const series = e.tellings.length > 1;
  const head = e.tellings[0];
  const range =
    series && e.lastReleasedAt && e.lastReleasedAt !== e.releasedAt
      ? `${formatDate(e.releasedAt)} – ${formatDate(e.lastReleasedAt)}`
      : formatDate(e.releasedAt);
  return (
    <li
      className={`entry ${e.proposed ? "entry-faded" : ""} ${e.note === "first" ? "is-first" : ""}`}
    >
      <div className="entry-meta">
        <Program name={e.film ? "Film" : e.program} />
        <span className="when">{range}</span>
        <Note e={e} />
      </div>
      {series ? (
        <>
          <h3 className="entry-title">
            {e.program} · {e.tellings.length} episodes
          </h3>
          <ol className="mt-1 mb-0 pl-5 text-sm text-ink-2">
            {e.tellings.map((t) => (
              <li key={t.mediaId}>{t.title}</li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <h3 className="entry-title">{head.title}</h3>
          {synopses[head.mediaId] && (
            <p className="mt-1.5 mb-0 max-w-[44em] text-sm text-ink-2">{synopses[head.mediaId]}</p>
          )}
        </>
      )}
    </li>
  );
}

/** The coverage record, as an evidence tag. */
function Record({ o, confirmed }: { o: CaseOverview; confirmed: number }) {
  return (
    <Exhibit
      label="Exhibit"
      mark="A"
      titleAs="h2"
      title={
        confirmed === 0
          ? "No confirmed coverage yet"
          : `Covered ${confirmed === 1 ? "once" : `${confirmed} times`}`
      }
      quiet={confirmed < 2}
    >
      {confirmed > 0 && (
        <>
          <p className="exhibit-body">
            {o.programs.length > 1 ? `By ${o.programs.length} programs` : "By one program"}
            {o.firstDate &&
              ` · ${
                o.firstDate === o.lastDate
                  ? formatDate(o.firstDate)
                  : o.firstDate.slice(0, 4) === o.lastDate?.slice(0, 4)
                    ? o.firstDate.slice(0, 4)
                    : `${o.firstDate.slice(0, 4)}–${o.lastDate?.slice(0, 4)}`
              }`}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {o.programs.map((p) => (
              <span key={p.key} className="cov-chip">
                {p.name}
                {p.count > 1 && <span className="text-same">×{p.count}</span>}
              </span>
            ))}
          </div>
        </>
      )}
    </Exhibit>
  );
}

function CasePage() {
  const c = Route.useLoaderData();
  const o = c.overview;
  const confirmed = o.entries.filter((e) => !e.proposed).length;

  return (
    <div className="wrap">
      <header className="page-head">
        <p className="kicker">Case file</p>
        <h1 className="page-title">{c.title}</h1>
        {(c.location || c.occurredYear) && (
          <p className="mt-3 mb-0 text-ink-2">
            {[c.location, c.occurredYear].filter(Boolean).join(" · ")}
          </p>
        )}
        {confirmed > 1 && (
          <p className="mt-5 mb-0">
            <Stamp size="lg" />
          </p>
        )}
        {c.summary && <p className="lede">{c.summary}</p>}
      </header>

      <div className="with-rail mt-8">
        <aside className="rail" aria-label="Coverage record">
          <Record o={o} confirmed={confirmed} />
        </aside>
        <section className="main" aria-labelledby="tellings">
          <div className="section-head mt-0">
            <h2 id="tellings" className="section-title">
              Every telling
            </h2>
            <span className="count">{o.entries.length}</span>
          </div>
          <ul className="entries timeline">
            {o.entries.map((e) => (
              <Entry key={e.tellings[0].mediaId} e={e} synopses={c.synopses} />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
