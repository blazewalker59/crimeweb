/**
 * The coverage badge and the list behind it — the whole point of the app:
 * has this case been covered before, by this program or another one?
 */
import { Link } from "@tanstack/react-router";
import { ChevronDown, Repeat } from "lucide-react";
import type { CoverageSummary, ProgramTally, RelatedTelling } from "@/lib/coverage";
import { tallyLabel } from "@/lib/coverage";
import { formatDate } from "@/lib/dates";

const MAX_CHIPS = 3;

function Chip({ t }: { t: ProgramTally }) {
  return t.sameProgram ? (
    <span
      className="chip border-same/30 bg-same-bg text-same"
      title={`Same program: ${t.name} covered this case before`}
    >
      <Repeat className="h-3 w-3" aria-hidden />
      <span className="sr-only">Same program: </span>
      {tallyLabel(t)}
    </span>
  ) : (
    <span className="chip border-zinc-200 bg-zinc-50 text-zinc-700">
      {t.film && <span className="text-zinc-500">Film:</span>}
      {tallyLabel(t)}
    </span>
  );
}

/** "Covered before by Dateline (same program) and 48 Hours", for screen readers. */
function summaryText(c: CoverageSummary): string {
  if (c.status === "first") return "First time covered";
  const parts = [
    ...c.sameProgram.map((t) => `${t.name} (same program)`),
    ...c.otherPrograms.map((t) => t.name),
  ];
  return `Covered before by ${parts.join(", ")}`;
}

/**
 * The badge. With `onToggle` it is the button that opens the full list.
 * Same program first: a revisit is the more surprising fact.
 */
export function CoverageBadge({
  coverage,
  open,
  onToggle,
  controls,
}: {
  coverage: CoverageSummary;
  open?: boolean;
  onToggle?: () => void;
  controls?: string;
}) {
  const chips = [...coverage.sameProgram, ...coverage.otherPrograms];
  const shown = chips.slice(0, MAX_CHIPS);
  const more = chips.length - shown.length;
  const expandable = onToggle && (coverage.prior.length > 0 || coverage.since.length > 0);

  const body =
    coverage.status === "first" ? (
      <span className="chip border-first/30 bg-first-bg text-first">First time covered</span>
    ) : (
      <>
        <span className="chip border-before/30 bg-before-bg text-before">
          Covered before
          {coverage.prior.length > 1 && (
            <span className="font-normal opacity-80">· {coverage.prior.length}×</span>
          )}
        </span>
        {shown.map((t) => (
          <Chip key={t.key} t={t} />
        ))}
        {more > 0 && <span className="text-xs text-zinc-500">+{more} more</span>}
      </>
    );

  if (!expandable) {
    return (
      <div className="flex flex-wrap items-center gap-1.5" aria-label={summaryText(coverage)}>
        {body}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${summaryText(coverage)}. ${open ? "Hide" : "Show"} coverage`}
      className="-mx-1 flex w-[calc(100%+0.5rem)] items-start gap-2 rounded-md px-1 py-0.5 text-left hover:bg-zinc-50"
    >
      <span className="flex flex-1 flex-wrap items-center gap-1.5">{body}</span>
      <ChevronDown
        className={`mt-1 h-4 w-4 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
        aria-hidden
      />
    </button>
  );
}

function RelatedItem({ t }: { t: RelatedTelling }) {
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
        <span className="font-semibold text-zinc-900">{t.program}</span>
        <span className="whitespace-nowrap text-zinc-500 tabular-nums">
          {formatDate(t.releasedAt)} · {t.gap}
        </span>
        {t.sameProgram && (
          <span className="tag bg-same-bg text-same">
            <Repeat className="mr-1 h-3 w-3" aria-hidden />
            Same program
          </span>
        )}
      </div>
      <p className="m-0 text-sm text-zinc-700">{t.title}</p>
    </li>
  );
}

/** The full prior coverage (and anything since), opened from the badge. */
export function CoverageList({
  id,
  coverage,
  caseId,
}: {
  id?: string;
  coverage: CoverageSummary;
  caseId: string;
}) {
  return (
    <div id={id} className="mt-2 rounded-md border border-zinc-200 bg-zinc-50/60 px-3 py-1">
      {coverage.prior.length > 0 && (
        <section>
          <h4 className="mt-2 mb-0 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
            Covered before
          </h4>
          <ul className="m-0 list-none divide-y divide-zinc-200 p-0">
            {coverage.prior.map((t) => (
              <RelatedItem key={t.mediaId} t={t} />
            ))}
          </ul>
        </section>
      )}
      {coverage.since.length > 0 && (
        <section>
          <h4 className="mt-2 mb-0 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
            Since then
          </h4>
          <ul className="m-0 list-none divide-y divide-zinc-200 p-0">
            {coverage.since.map((t) => (
              <RelatedItem key={t.mediaId} t={t} />
            ))}
          </ul>
        </section>
      )}
      <p className="my-2 text-xs">
        <Link
          to="/case/$caseId"
          params={{ caseId }}
          className="font-medium text-blue-700 hover:underline"
        >
          Every telling of this case →
        </Link>
      </p>
    </div>
  );
}
