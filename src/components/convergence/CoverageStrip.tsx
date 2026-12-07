/**
 * The coverage strip: one lane per Source, one mark per Media Item, laid out
 * on a shared time axis.
 *
 * This is what makes Convergence legible at a glance. A list of "Also on X,
 * 12 days apart" says it happened; lanes show the shape of it — who went
 * first, how tightly the rest followed, and whether the Case went quiet and
 * came back. Shaded bands are Waves; a red band is a Wave that converged.
 *
 * Pure layout over percentages, no charting dependency, so it reflows to any
 * width and costs nothing on the client.
 */
import { daysBetween } from "@/lib/convergence";

export interface StripPoint {
  id: string;
  sourceName: string;
  title: string;
  /** YYYY-MM-DD */
  releasedAt: string;
  /** Proposed links draw hollow: shown, but not counted toward anything. */
  unconfirmed?: boolean;
}

export interface StripBand {
  start: string;
  end: string;
  converged: boolean;
}

interface Props {
  points: Array<StripPoint>;
  bands?: Array<StripBand>;
  /** Short label for screen readers, e.g. "3 sources over 41 days". */
  label: string;
  compact?: boolean;
}

/** Pad so a one-day span (or a lone mark) is not drawn on the frame edge. */
function span(points: Array<StripPoint>, bands: Array<StripBand>) {
  const dates = [
    ...points.map((p) => p.releasedAt),
    ...bands.flatMap((b) => [b.start, b.end]),
  ].sort();
  const first = dates[0];
  const last = dates[dates.length - 1];
  const days = Math.max(daysBetween(first, last), 1);
  const pad = Math.max(Math.round(days * 0.06), 3);
  return { first, last, days, pad, total: days + pad * 2 };
}

export function stripPosition(date: string, first: string, pad: number, total: number): number {
  const pct = ((daysBetween(first, date) + pad) / total) * 100;
  return Math.min(100, Math.max(0, pct));
}

const short = (iso: string, withYear: boolean) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  });

export function CoverageStrip({ points, bands = [], label, compact = false }: Props) {
  if (points.length === 0) return null;

  // Lanes in order of first appearance, so the Lead Source is the top lane.
  const lanes: Array<string> = [];
  for (const p of [...points].sort((a, b) => (a.releasedAt < b.releasedAt ? -1 : 1))) {
    if (!lanes.includes(p.sourceName)) lanes.push(p.sourceName);
  }

  const { first, last, days, pad, total } = span(points, bands);
  const at = (date: string) => stripPosition(date, first, pad, total);
  const longSpan = days > 300;
  const laneHeight = compact ? "h-5" : "h-7";

  return (
    <figure className="w-full" role="img" aria-label={label}>
      <div className="flex">
        <div className={`${compact ? "w-16" : "w-20 sm:w-24"} shrink-0`}>
          {lanes.map((lane) => (
            <div
              key={lane}
              className={`${laneHeight} flex items-center pr-2 text-[10px] font-semibold uppercase tracking-wide text-chalk-muted`}
            >
              <span className="truncate">{lane}</span>
            </div>
          ))}
        </div>

        <div className="relative min-w-0 flex-1 rounded-md bg-crime-black/60 ring-1 ring-white/5">
          {bands.map((b) => {
            const left = at(b.start);
            const width = Math.max(at(b.end) - left, 0.8);
            return (
              <div
                key={`${b.start}_${b.end}`}
                className={`absolute inset-y-0 rounded-sm ${
                  b.converged ? "bg-blood/20 ring-1 ring-blood/40" : "bg-white/[0.04]"
                }`}
                style={{ left: `${left}%`, width: `${width}%` }}
                aria-hidden
              />
            );
          })}

          {lanes.map((lane) => (
            <div key={lane} className={`${laneHeight} relative`}>
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" aria-hidden />
              {points
                .filter((p) => p.sourceName === lane)
                .map((p) => (
                  <span
                    key={p.id}
                    title={`${p.sourceName} · ${short(p.releasedAt, true)} · ${p.title}`}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                      compact ? "h-2.5 w-2.5" : "h-3 w-3"
                    } ${
                      p.unconfirmed
                        ? "bg-crime-black ring-2 ring-chalk-dim"
                        : "bg-blood-glow ring-2 ring-crime-black"
                    }`}
                    style={{ left: `${at(p.releasedAt)}%` }}
                  />
                ))}
            </div>
          ))}
        </div>
      </div>

      <figcaption
        className={`mt-1 flex justify-between text-[10px] tabular-nums text-chalk-dim ${
          compact ? "pl-16" : "pl-20 sm:pl-24"
        }`}
      >
        <span>{short(first, longSpan)}</span>
        <span>{short(last, true)}</span>
      </figcaption>
    </figure>
  );
}
