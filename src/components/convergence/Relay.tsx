/**
 * A Wave read as a relay: the Lead Source, then each Source that followed,
 * with its Lag. Same-day arrivals are all marked as leading.
 */
import { ArrowRight } from "lucide-react";
import type { SourceArrival } from "@/lib/convergence";
import { humanDays } from "@/lib/convergence";

export const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export function Relay({ arrivals }: { arrivals: Array<SourceArrival> }) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Order of coverage">
      {arrivals.map((a, i) => (
        <li key={a.sourceId} className="flex items-center gap-1.5">
          {/* A same-day arrival did not follow anyone, so no arrow. */}
          {i > 0 &&
            (a.lagDays === 0 ? (
              <span className="text-chalk-dim" aria-hidden>
                &amp;
              </span>
            ) : (
              <ArrowRight className="h-3 w-3 text-chalk-dim" aria-hidden />
            ))}
          <span
            className={`rounded-md px-2 py-1 ring-1 ${
              a.lagDays === 0
                ? "bg-blood/15 text-chalk ring-blood/30"
                : "bg-crime-elevated text-chalk-muted ring-white/5"
            }`}
          >
            <span className="font-semibold text-chalk">{a.sourceName}</span>{" "}
            <span className="tabular-nums">
              {a.lagDays === 0 ? `first · ${fmtDay(a.firstAt)}` : `+${humanDays(a.lagDays)}`}
            </span>
            {a.itemCount > 1 && <span className="ml-1 text-chalk-dim">×{a.itemCount}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
