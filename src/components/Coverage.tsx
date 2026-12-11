/**
 * The coverage stamp and the list behind it — the whole point of the app:
 * has this case been covered before, by this program or another one?
 */
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { FirstStamp, Stamp } from "./broadcast";
import { Program } from "./Program";
import type { CoverageSummary, ProgramTally, RelatedTelling } from "@/lib/coverage";
import { tallyLabel } from "@/lib/coverage";
import { formatDate } from "@/lib/dates";

const MAX_CHIPS = 3;

function Chip({ t }: { t: ProgramTally }) {
  return t.sameProgram ? (
    <span
      className="cov-chip cov-chip-same"
      title={`Same program: ${t.name} covered this case before`}
    >
      <span aria-hidden>↻</span>
      <span className="sr-only">Same program: </span>
      {tallyLabel(t)}
    </span>
  ) : (
    <span className="cov-chip">
      {t.film && <span className="text-ink-3">Film:</span>}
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
 * The stamp, and who told it before. With `onToggle` it is the button that
 * opens the full list. Same program first: a revisit is the more surprising
 * fact.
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
      <FirstStamp size="sm" />
    ) : (
      <>
        <Stamp size="sm" count={coverage.prior.length} />
        {shown.map((t) => (
          <Chip key={t.key} t={t} />
        ))}
        {more > 0 && <span className="cov-more">+{more} more</span>}
      </>
    );

  if (!expandable) {
    return (
      <div className="cov cov-static" aria-label={summaryText(coverage)}>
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
      className="cov-toggle"
    >
      <span className="cov">{body}</span>
      <ChevronDown className="chev" aria-hidden />
    </button>
  );
}

function RelatedItem({ t }: { t: RelatedTelling }) {
  return (
    <li>
      <div className="record-meta">
        <Program name={t.program} />
        <span className="when">
          {formatDate(t.releasedAt)} · {t.gap}
        </span>
        {t.sameProgram && (
          <span className="tag tag-same">
            <span aria-hidden>↻</span> Same program
          </span>
        )}
      </div>
      <p className="record-title">{t.title}</p>
    </li>
  );
}

/** The full prior coverage (and anything since), opened from the stamp. */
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
    <div id={id} className="record">
      {coverage.prior.length > 0 && (
        <section>
          <h4>Covered before</h4>
          <ul>
            {coverage.prior.map((t) => (
              <RelatedItem key={t.mediaId} t={t} />
            ))}
          </ul>
        </section>
      )}
      {coverage.since.length > 0 && (
        <section>
          <h4>Since then</h4>
          <ul>
            {coverage.since.map((t) => (
              <RelatedItem key={t.mediaId} t={t} />
            ))}
          </ul>
        </section>
      )}
      <p className="my-2.5">
        <Link to="/case/$caseId" params={{ caseId }} className="link-arrow">
          Every telling of this case →
        </Link>
      </p>
    </div>
  );
}
