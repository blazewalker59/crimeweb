/**
 * Latest — what the true crime programs just aired, newest first, grouped by
 * day, each with whether its case has been covered before (ADR-0009).
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { Repeat } from "lucide-react";
import type { FeedCase, FeedRow } from "@/server/coverage-data";
import { CoverageBadge, CoverageList } from "@/components/Coverage";
import { EmptyState, Loading } from "@/components/common";
import { airToday, byDay, dayHeading, formatDate } from "@/lib/dates";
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
  beforeLoad: async () => {
    if (!(await currentUser())) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search }) => ({ source: search.source, until: search.until }),
  loader: async ({ deps }) => ({
    ...(await getLatest({ data: deps })),
    today: airToday(),
  }),
  head: () => ({ meta: [{ title: "Latest — CrimeWeb" }] }),
  pendingComponent: () => <Loading />,
  component: Latest,
});

function CaseLine({ row, c }: { row: FeedRow; c: FeedCase }) {
  const [open, setOpen] = useState(false);
  const panel = `cov-${row.mediaId}-${c.caseId}`;
  return (
    <div className="mt-1.5">
      <p className="m-0 text-sm">
        <Link
          to="/case/$caseId"
          params={{ caseId: c.caseId }}
          className="font-medium text-zinc-900 underline decoration-zinc-300 underline-offset-2 hover:decoration-zinc-600"
        >
          {c.title}
        </Link>
        {(c.location || c.occurredYear) && (
          <span className="text-zinc-500">
            {" "}
            · {[c.location, c.occurredYear].filter(Boolean).join(", ")}
          </span>
        )}
        {c.proposed && (
          <span
            className="tag ml-1.5 bg-zinc-100 text-zinc-600"
            title="Matched by the machine with low confidence; awaiting review in Fix"
          >
            Unconfirmed match
          </span>
        )}
      </p>
      <div className="mt-1.5">
        <CoverageBadge
          coverage={c.coverage}
          open={open}
          onToggle={() => setOpen((o) => !o)}
          controls={panel}
        />
      </div>
      {open && <CoverageList id={panel} coverage={c.coverage} caseId={c.caseId} />}
    </div>
  );
}

const STATE_NOTE: Record<Exclude<FeedRow["state"], "linked">, string> = {
  pending: "Not matched to a case yet",
  failed: "Couldn't tell which case this is",
  unlinked: "Not linked to a case",
};

function Row({ row }: { row: FeedRow }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
        <span className="font-semibold tracking-wide text-zinc-900 uppercase">
          {row.sourceName}
        </span>
        {row.repeatOf && (
          <span className="tag bg-same-bg text-same">
            <Repeat className="mr-1 h-3 w-3" aria-hidden />
            Repeat of {formatDate(row.repeatOf)}
          </span>
        )}
      </div>
      <h3 className="m-0 mt-0.5 text-[15px] leading-snug font-semibold">{row.title}</h3>
      {row.state === "linked" ? (
        row.cases.map((c) => <CaseLine key={c.caseId} row={row} c={c} />)
      ) : (
        <p className="mt-0.5 mb-0 text-[13px] text-zinc-400">{STATE_NOTE[row.state]}</p>
      )}
    </li>
  );
}

function Latest() {
  const { rows, nextUntil, sources, today } = Route.useLoaderData();
  const { source, until } = Route.useSearch();
  const days = byDay(rows);
  const current = sources.find((s) => s.id === source);

  return (
    <div className="mx-auto max-w-3xl px-4 pt-5">
      <h1 className="m-0 text-2xl font-bold tracking-tight">{current ? current.name : "Latest"}</h1>
      <p className="mt-1 mb-0 text-sm text-zinc-600">
        New episodes across the major true crime programs, and whether each case has been covered
        before.
      </p>

      <nav
        aria-label="Filter by program"
        className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
      >
        <FilterChip label="All programs" on={!source} search={{}} />
        {sources.map((s) => (
          <FilterChip key={s.id} label={s.name} on={source === s.id} search={{ source: s.id }} />
        ))}
      </nav>

      {until && (
        <p className="mt-3 mb-0 text-sm">
          <span className="text-zinc-600">Showing {formatDate(until)} and earlier · </span>
          <Link to="/" search={source ? { source } : {}} className="text-blue-700 hover:underline">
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
          <section key={day} aria-labelledby={`day-${day}`} className="mt-4">
            <h2
              id={`day-${day}`}
              className="sticky top-12 z-10 m-0 border-b border-zinc-200 bg-white/95 py-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase backdrop-blur"
            >
              {dayHeading(day, today)}
              {["Today", "Yesterday"].includes(dayHeading(day, today)) && (
                <span className="ml-2 font-normal normal-case">{formatDate(day)}</span>
              )}
            </h2>
            <ul className="m-0 list-none divide-y divide-zinc-100 p-0">
              {items.map((r) => (
                <Row key={r.mediaId} row={r} />
              ))}
            </ul>
          </section>
        ))
      )}

      {nextUntil && (
        <div className="mt-6 text-center">
          <Link to="/" search={{ ...(source ? { source } : {}), until: nextUntil }} className="btn">
            Older episodes
          </Link>
        </div>
      )}
    </div>
  );
}

function FilterChip({ label, on, search }: { label: string; on: boolean; search: LatestSearch }) {
  return (
    <Link
      to="/"
      search={search}
      aria-current={on ? "true" : undefined}
      className={`chip shrink-0 !py-1.5 text-[13px] ${
        on
          ? "border-zinc-900 bg-zinc-900 text-white"
          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"
      }`}
    >
      {label}
    </Link>
  );
}
