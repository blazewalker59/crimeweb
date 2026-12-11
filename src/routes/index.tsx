/**
 * Latest — what the true crime programs just aired, newest first, grouped by
 * day, each with whether its case has been covered before (ADR-0009).
 *
 * Signed out, "/" is the public landing page instead (components/Landing.tsx):
 * illustrative sample data only, nothing from the case graph.
 */
import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { FeedCase, FeedRow, FeedSource } from "@/server/coverage-data";
import { CoverageBadge, CoverageList } from "@/components/Coverage";
import { OnAir } from "@/components/OnAir";
import { Program } from "@/components/Program";
import { Chyron, Exhibit, RecDot, recordOnAir } from "@/components/broadcast";
import { EmptyState, Loading } from "@/components/common";
import { Landing, landingHead } from "@/components/Landing";
import { airToday, byDay, dayHeading, formatDate } from "@/lib/dates";
import { requestOrigin } from "@/lib/origin";
import { currentUser } from "@/server/auth";
import { getLatest } from "@/server/coverage";

interface LatestSearch {
  source?: string;
  until?: string;
}

export const Route = createFileRoute("/")({
  // Both optional, and omitted rather than undefined so links to "/" need not
  // pass them.
  validateSearch: (s: Record<string, unknown>): LatestSearch => ({
    ...(typeof s.source === "string" && s.source ? { source: s.source } : {}),
    ...(typeof s.until === "string" && s.until ? { until: s.until } : {}),
  }),
  beforeLoad: async () => ({ signedIn: Boolean(await currentUser()) }),
  loaderDeps: ({ search }) => ({ source: search.source, until: search.until }),
  // Signed out, nothing is read from the graph: getLatest would refuse anyway.
  loader: async ({ deps, context }) =>
    context.signedIn
      ? {
          signedIn: true as const,
          ...(await getLatest({ data: deps })),
          today: airToday(),
        }
      : { signedIn: false as const, origin: requestOrigin() },
  head: ({ loaderData }) =>
    loaderData && !loaderData.signedIn
      ? landingHead(loaderData.origin)
      : { meta: [{ title: "Latest — CrimeWeb" }] },
  pendingComponent: () => <Loading />,
  component: Home,
});

function Home() {
  const data = Route.useLoaderData();
  return data.signedIn ? <Latest /> : <Landing />;
}

function CaseLine({ row, c }: { row: FeedRow; c: FeedCase }) {
  const [open, setOpen] = useState(false);
  const panel = `cov-${row.mediaId}-${c.caseId}`;
  return (
    <div>
      <p className="entry-case">
        <Link to="/case/$caseId" params={{ caseId: c.caseId }}>
          {c.title}
        </Link>
        {(c.location || c.occurredYear) && (
          <span className="where">
            {" "}
            · {[c.location, c.occurredYear].filter(Boolean).join(", ")}
          </span>
        )}
        {c.proposed && (
          <span
            className="tag tag-muted ml-2"
            title="Matched by the machine with low confidence; awaiting review in Fix"
          >
            Unconfirmed match
          </span>
        )}
      </p>
      <CoverageBadge
        coverage={c.coverage}
        open={open}
        onToggle={() => setOpen((o) => !o)}
        controls={panel}
      />
      {open && <CoverageList id={panel} coverage={c.coverage} caseId={c.caseId} />}
    </div>
  );
}

const STATE_NOTE: Record<Exclude<FeedRow["state"], "linked">, string> = {
  pending: "Not matched to a case yet",
  failed: "Couldn't tell which case this is",
  unlinked: "Not linked to a case",
};

/** One airing: program bug, episode, the case it tells, and the stamp. */
function Row({ row, today }: { row: FeedRow; today: string }) {
  return (
    <li className="entry">
      <div className="entry-meta">
        <Program name={row.sourceName} />
        <OnAir releasedAt={row.releasedAt} today={today} />
        {row.repeatOf && (
          <span className="tag tag-same">
            <span aria-hidden>↻</span> Repeat of {formatDate(row.repeatOf)}
          </span>
        )}
      </div>
      <h3 className="entry-title">{row.title}</h3>
      {row.state === "linked" ? (
        row.cases.map((c) => <CaseLine key={c.caseId} row={row} c={c} />)
      ) : (
        <p className="entry-note">{STATE_NOTE[row.state]}</p>
      )}
    </li>
  );
}

/** A day's slate. Today is "Tonight", on a red bug. */
function DayHeading({ day, today }: { day: string; today: string }) {
  const heading = dayHeading(day, today);
  const tonight = heading === "Today";
  const relative = tonight || heading === "Yesterday";
  return (
    <h2 id={`day-${day}`} className={`day ${tonight ? "day-tonight" : ""}`}>
      <span className="day-bug">
        {tonight && <RecDot />}
        {tonight ? "Tonight" : heading}
      </span>
      {relative && <span className="sr-only">, {formatDate(day)}</span>}
      <span className="timecode" aria-hidden>
        {day.replaceAll("-", ".")}
      </span>
    </h2>
  );
}

function ProgramFilters({ source, sources }: { source?: string; sources: Array<FeedSource> }) {
  // On a small screen the strip scrolls sideways: bring the chosen program in.
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = strip.current;
    const on = nav?.querySelector<HTMLElement>("[data-on]");
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - 16;
  }, [source]);
  return (
    <nav ref={strip} aria-label="Filter by program" className="filters">
      <FilterChip label="All programs" on={!source} search={{}} />
      {sources.map((s) => (
        <FilterChip
          key={s.id}
          label={s.name}
          count={s.episodes}
          on={source === s.id}
          search={{ source: s.id }}
        />
      ))}
    </nav>
  );
}

function Latest() {
  const data = Route.useLoaderData();
  const { source, until } = Route.useSearch();
  const signedIn = data.signedIn;
  const rows = signedIn ? data.rows : [];
  const today = signedIn ? data.today : "";
  const firstPage = !source && !until;
  const tonight = rows.filter((r) => r.releasedAt === today).length;

  // The header's ON AIR light (see recordOnAir): only the unfiltered first
  // page knows what aired tonight across every program.
  useEffect(() => {
    if (signedIn && firstPage) recordOnAir(today, tonight);
  }, [signedIn, firstPage, today, tonight]);

  if (!data.signedIn) return null;
  const { nextUntil, sources } = data;
  const days = byDay(rows);
  const current = sources.find((s) => s.id === source);
  const linked = rows.flatMap((r) => (r.state === "linked" ? [r] : []));
  const before = linked.filter((r) => r.cases.some((c) => c.coverage.status === "before")).length;
  const first = linked.length - before;

  return (
    <div className="wrap">
      <header className="page-head">
        <p className="kicker">{current ? "Program" : "Tonight's rundown"}</p>
        <h1 className="page-title">{current ? current.name : "Latest"}</h1>
        <p className="lede">
          {current
            ? `Every ${current.name} episode, newest first, and whether each case has been covered before.`
            : "New episodes across the major true crime programs, and whether each case has been covered before."}
        </p>
      </header>

      {rows.length > 0 && !until && (
        <Chyron
          small
          className="mt-5 sm:mt-6"
          bug="Just aired"
          items={rows.slice(0, 8).map((r) => (
            <span key={r.mediaId}>
              <b>{r.sourceName}</b>
              {r.title}
            </span>
          ))}
        />
      )}

      <div className="with-rail mt-5 sm:mt-6">
        <div className="main">
          <div className="rail-hide">
            <ProgramFilters source={source} sources={sources} />
          </div>

          {until && (
            <p className="mt-4 mb-0 text-sm">
              <span className="text-ink-2">Showing {formatDate(until)} and earlier · </span>
              <Link to="/" search={source ? { source } : {}} className="link">
                Back to newest
              </Link>
            </p>
          )}

          {rows.length === 0 ? (
            <EmptyState title="Nothing has aired yet">
              Ingest runs daily and fills this in as episodes air.
            </EmptyState>
          ) : (
            days.map(({ day, items }) => (
              <section key={day} aria-labelledby={`day-${day}`} className="mt-5">
                <DayHeading day={day} today={today} />
                <ul className="entries">
                  {items.map((r) => (
                    <Row key={r.mediaId} row={r} today={today} />
                  ))}
                </ul>
              </section>
            ))
          )}

          {nextUntil && (
            <div className="mt-8 text-center">
              <Link
                to="/"
                search={{ ...(source ? { source } : {}), until: nextUntil }}
                className="btn"
              >
                Older episodes
              </Link>
            </div>
          )}
        </div>

        <aside className="rail rail-only" aria-label="Rundown">
          <Exhibit label="Rundown" quiet>
            <dl className="tally">
              <div className={tonight > 0 ? "is-red" : ""}>
                <dt>Tonight</dt>
                <dd>{tonight}</dd>
              </div>
              <div className={before > 0 ? "is-red" : ""}>
                <dt>Before</dt>
                <dd>{before}</dd>
              </div>
              <div>
                <dt>First</dt>
                <dd>{first}</dd>
              </div>
            </dl>
            <p className="mt-2 mb-0 text-xs text-ink-3">
              Of the {rows.length} episodes on this page: aired tonight, covered before, and first
              time covered.
            </p>
            <p className="label mt-5">Programs</p>
            <ProgramFilters source={source} sources={sources} />
          </Exhibit>
        </aside>
      </div>
    </div>
  );
}

function FilterChip({
  label,
  count,
  on,
  search,
}: {
  label: string;
  count?: number;
  on: boolean;
  search: LatestSearch;
}) {
  return (
    // The router marks every link to "/" active whatever its search; compare
    // the search too, so only the chosen program is current.
    <Link
      to="/"
      search={search}
      activeOptions={{ exact: true, includeSearch: true }}
      data-on={on || undefined}
      className="filter"
    >
      {label}
      {count !== undefined && (
        <span className="filter-count">
          {count}
          <span className="sr-only"> episodes</span>
        </span>
      )}
    </Link>
  );
}
