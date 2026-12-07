/**
 * The Convergence briefing (ADR-0004).
 *
 * Convergence is the signal the product exists to surface, and it is rare —
 * roughly one Case in twenty. Elsewhere it appears as a property (a red dot on
 * the timeline, a multiplier inside Heat). Here it is the subject: each card
 * is one Convergence, read as a relay — who covered the Case first, who
 * followed and how far behind — with the ledger of who tends to lead.
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Radar, RotateCcw } from "lucide-react";
import type { Period } from "@/lib/convergence";
import type { BriefingItem } from "@/server/briefing";
import { EmptyState, Loading } from "@/components/common";
import { CoverageStrip } from "@/components/convergence/CoverageStrip";
import { Relay, fmtDay } from "@/components/convergence/Relay";
import { DEFAULT_PERIOD, humanDays, isPeriod } from "@/lib/convergence";
import { currentUser } from "@/server/auth";
import { getBriefing } from "@/server/briefing";

const PERIOD_LABELS: Record<Period, string> = {
  "30d": "30 days",
  "90d": "90 days",
  "1y": "Year",
  all: "All time",
};

const PERIOD_PHRASE: Record<Period, string> = {
  "30d": "in the last 30 days",
  "90d": "in the last 90 days",
  "1y": "in the last year",
  all: "ever",
};

export const Route = createFileRoute("/briefing")({
  // Omitted rather than defaulted in the URL, so plain /briefing links work.
  validateSearch: (s: Record<string, unknown>): { period?: Period } =>
    isPeriod(s.period) && s.period !== DEFAULT_PERIOD ? { period: s.period } : {},
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search }) => ({ period: search.period ?? DEFAULT_PERIOD }),
  loader: async ({ deps }) => await getBriefing({ data: deps.period }),
  pendingComponent: () => <Loading message="Reading the wires..." />,
  component: BriefingPage,
});

function median(values: Array<number>): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

function PeriodTabs({ current }: { current: Period }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Briefing period">
      {(Object.keys(PERIOD_LABELS) as Array<Period>).map((p) => (
        <Link
          key={p}
          to="/briefing"
          search={p === DEFAULT_PERIOD ? {} : { period: p }}
          className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
            current === p
              ? "bg-blood text-chalk"
              : "bg-crime-surface text-chalk-muted hover:text-chalk"
          }`}
        >
          {PERIOD_LABELS[p]}
        </Link>
      ))}
    </nav>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl bg-crime-surface px-3 py-3 ring-1 ring-white/5 sm:px-4">
      <p className="text-lg font-bold tabular-nums text-chalk sm:text-2xl">{value}</p>
      <p className="mt-0.5 text-xs text-chalk-dim">{label}</p>
    </div>
  );
}

function ConvergenceCard({ item }: { item: BriefingItem }) {
  const c = item.case;
  const startYear = Number(item.start.slice(0, 4));
  const yearsLater = c.occurredYear ? startYear - c.occurredYear : null;

  return (
    <li className="rounded-xl bg-crime-surface p-4 ring-1 ring-white/5">
      <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wide">
        <span className="text-blood-glow">Converged {fmtDay(item.convergedAt)}</span>
        <span className="rounded bg-white/5 px-1.5 py-0.5 text-chalk-muted">
          {item.arrivals.length} sources
        </span>
        {item.revivalAfterDays !== null && (
          <span className="flex items-center gap-1 rounded bg-tape/15 px-1.5 py-0.5 text-tape">
            <RotateCcw className="h-3 w-3" aria-hidden />
            Revival · quiet {humanDays(item.revivalAfterDays)}
          </span>
        )}
        {c.isProvisional && (
          <span className="rounded bg-tape/15 px-1.5 py-0.5 text-tape">Provisional</span>
        )}
      </div>

      <h2 className="mt-2 text-lg font-semibold leading-snug">
        <Link
          to="/cases/$caseId"
          params={{ caseId: c.id }}
          className="text-chalk hover:text-blood-glow transition-colors"
        >
          {c.displayTitle}
        </Link>
      </h2>
      {(c.location || c.occurredYear) && (
        <p className="mt-0.5 text-xs text-chalk-dim">
          {[
            c.location,
            c.occurredYear &&
              (yearsLater && yearsLater > 1
                ? `${c.occurredYear} — covered ${yearsLater} years later`
                : String(c.occurredYear)),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      <div className="mt-3">
        <Relay arrivals={item.arrivals} />
      </div>

      <div className="mt-4">
        <CoverageStrip
          compact
          label={`${item.arrivals.length} sources covered this case between ${fmtDay(item.start)} and ${fmtDay(item.end)}`}
          points={item.points.map((p) => ({
            id: p.mediaId,
            sourceName: p.sourceName,
            title: p.title,
            releasedAt: p.releasedAt,
          }))}
          bands={[{ start: item.start, end: item.end, converged: true }]}
        />
      </div>
    </li>
  );
}

function BriefingPage() {
  const briefing = Route.useLoaderData();
  const { period, items, records, casesCovered } = briefing;
  const lags = items.flatMap((i) => i.arrivals.filter((a) => a.lagDays > 0).map((a) => a.lagDays));
  const typicalLag = median(lags);
  // Distinct Cases, not Convergences: one Case can converge twice in a period.
  const convergedCases = new Set(items.map((i) => i.case.id)).size;
  const share = casesCovered > 0 ? Math.round((convergedCases / casesCovered) * 100) : 0;
  const wider = (Object.keys(PERIOD_LABELS) as Array<Period>).slice(
    (Object.keys(PERIOD_LABELS) as Array<Period>).indexOf(period) + 1,
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-3xl font-bold text-chalk">
          <Radar className="h-7 w-7 text-blood-light" aria-hidden />
          Convergence briefing
        </h1>
        <p className="text-chalk-muted mt-1 max-w-2xl">
          Cases that pulled a second Source onto them — who covered each one first, and how long the
          rest took to follow.
        </p>
      </header>

      <PeriodTabs current={period} />

      {items.length === 0 ? (
        <EmptyState
          icon={<Radar className="h-10 w-10" />}
          title={`Nothing converged ${PERIOD_PHRASE[period]}`}
          description={
            casesCovered > 0
              ? `${casesCovered} ${casesCovered === 1 ? "case was" : "cases were"} covered, each by a single Source. Convergence is rare — roughly one case in twenty — so short periods are often quiet.`
              : "No confirmed coverage in this period yet. Ingest runs daily; confirmed links in the review queue feed this page."
          }
          action={
            wider.length > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                {wider.map((p) => (
                  <Link
                    key={p}
                    to="/briefing"
                    search={{ period: p }}
                    className="rounded-lg bg-crime-elevated px-3 py-1.5 text-sm font-medium text-chalk hover:bg-white/10 transition-colors"
                  >
                    Widen to {PERIOD_LABELS[p].toLowerCase()}
                  </Link>
                ))}
              </div>
            )
          }
        />
      ) : (
        <>
          <section className="mt-6 grid grid-cols-3 gap-2 sm:gap-3" aria-label="Summary">
            <Stat value={String(items.length)} label={`converged ${PERIOD_PHRASE[period]}`} />
            <Stat value={`${share}%`} label={`of ${casesCovered} cases covered`} />
            <Stat
              value={typicalLag === null ? "—" : humanDays(typicalLag)}
              label="typical lag behind the first source"
            />
          </section>

          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_18rem]">
            <ul className="space-y-4">
              {items.map((item) => (
                <ConvergenceCard key={`${item.case.id}_${item.start}`} item={item} />
              ))}
            </ul>

            <aside className="lg:sticky lg:top-24 lg:self-start">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-chalk-dim">
                Who gets there first
              </h2>
              <p className="mt-1 text-xs text-chalk-dim">
                Across these convergences. A same-day airing counts as a lead for both.
              </p>
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wide text-chalk-dim">
                    <th className="pb-2 font-semibold">Source</th>
                    <th className="pb-2 text-right font-semibold">Led</th>
                    <th className="pb-2 text-right font-semibold">Followed</th>
                    <th className="pb-2 text-right font-semibold">Typ. lag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {records.map((r) => (
                    <tr key={r.sourceId}>
                      <td className="py-2 font-medium text-chalk">{r.sourceName}</td>
                      <td className="py-2 text-right tabular-nums text-chalk">{r.led}</td>
                      <td className="py-2 text-right tabular-nums text-chalk-muted">
                        {r.followed}
                      </td>
                      <td className="py-2 text-right tabular-nums text-chalk-muted">
                        {r.medianLagDays === null ? "—" : humanDays(r.medianLagDays)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
