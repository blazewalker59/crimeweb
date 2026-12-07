/**
 * The Cutting Room's shared header: Review, Merge and Narration are benches in one
 * room. Editing the case graph is editing the story, and anyone on the invite
 * list can undo anything here (ADR-0002).
 */
import { Link } from "@tanstack/react-router";
import type { NarrationStatus } from "@/server/narration-data";

export function CuttingRoomHeader({
  current,
  title,
  lede,
}: {
  current: "review" | "merge" | "narration";
  title: string;
  lede: string;
}) {
  return (
    <header className="pt-12">
      <div className="label label-sodium">The Cutting Room</div>
      <h1 className="display mt-3 text-[44px] sm:text-[64px]">{title}</h1>
      <p className="narrator mt-3 max-w-2xl text-lg">{lede}</p>
      <nav aria-label="Cutting Room" className="mt-6 flex gap-6 border-b border-line">
        {(
          [
            ["review", "/review", "Review links"],
            ["merge", "/merge", "Merge stories"],
            ["narration", "/narration", "Narration"],
          ] as const
        ).map(([key, to, label]) => (
          <Link
            key={key}
            to={to}
            aria-current={current === key ? "page" : undefined}
            className={`label -mb-px border-b-2 py-3 !text-[12px] ${
              current === key ? "border-sodium !text-bone" : "border-transparent hover:!text-bone"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

/** How the narration bench describes each Story's narration (ADR-0007). */
export const NARRATION_STATUS: Record<
  NarrationStatus,
  { label: string; tone: string; note: string }
> = {
  fresh: { label: "Current", tone: "tag-open", note: "written for today's tellings" },
  stale: {
    label: "Out of date",
    tone: "tag-sodium",
    note: "a telling changed; the next run rewrites the draft",
  },
  never: { label: "Not yet", tone: "tag-open", note: "waiting its turn in the daily budget" },
  failing: { label: "Failing", tone: "tag-wide", note: "the model's answers keep failing checks" },
  requested: { label: "Queued", tone: "tag-sodium", note: "an editor asked for a fresh draft" },
};
