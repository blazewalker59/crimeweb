/**
 * Story order against air order. One row per telling, in the order they
 * aired; each draws a bar across the chapters it covers. When the rows step
 * backwards — a later telling covering earlier chapters — the two orders
 * disagree, and that's why the watch order exists.
 *
 * A plain CSS grid rather than a chart: it reflows to a phone and reads
 * correctly to a screen reader as a list.
 */
import type { StoryView } from "@/lib/story";
import { Redacted } from "@/components/noir/Redacted";
import { fmtDay } from "@/lib/story";

export function StoryVsAir({ story }: { story: StoryView }) {
  const aired = [...story.order].sort((a, b) => a.airRank - b.airRank);
  const cols = story.chapters.length;
  const col = (p: (typeof story.chapters)[number]["phase"]) =>
    story.chapters.findIndex((ch) => ch.phase === p);

  return (
    <div className="border border-line bg-[linear-gradient(180deg,rgb(236_228_212/0.025),transparent)] px-4 py-5 sm:px-8 sm:py-7">
      <div className="grid grid-cols-[64px_1fr] gap-x-2.5 sm:grid-cols-[minmax(92px,150px)_1fr] sm:gap-x-6">
        <div className="self-end pb-2">
          <div className="label label-sodium !text-[9.5px] sm:!text-[11px]">
            <span className="sm:hidden">Story →</span>
            <span className="hidden sm:inline">As it happened →</span>
          </div>
          <div className="label mt-1 !text-[9.5px] sm:!text-[11px]">
            <span className="sm:hidden">Aired ↓</span>
            <span className="hidden sm:inline">As it aired ↓</span>
          </div>
        </div>
        <div
          className="grid gap-1 pb-2"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          aria-hidden
        >
          {story.chapters.map((ch) => (
            <div
              key={ch.phase}
              className={`overflow-hidden border px-0 py-1.5 text-center font-display text-[13px] whitespace-nowrap sm:px-1.5 sm:text-[16px] ${
                ch.state === "untold" || ch.state === "skipped"
                  ? "border-dashed border-line-2 text-bone-3"
                  : ch.state === "seen"
                    ? "border-sodium/60 text-bone"
                    : "border-line-2 text-bone-2"
              }`}
            >
              {ch.numeral}
              <span className="hidden lg:inline">
                {" · "}
                <Redacted value={ch.title} dark />
              </span>
            </div>
          ))}
        </div>

        <ol className="contents">
          {aired.map((t) => {
            const start = col(t.opens);
            const end = col(t.reaches);
            const tone = t.watched
              ? "bg-sodium/25 border-sodium/70"
              : t.isNew
                ? "bg-crimson/25 border-crimson-2"
                : "bg-ink-3 border-line-2";
            return (
              <li key={t.mediaId} className="contents">
                <div className="min-w-0 border-t border-line py-2.5">
                  <div className="src truncate">{t.sourceName}</div>
                  <div className="text-[11.5px] text-bone-3">
                    {t.releasedAt ? fmtDay(t.releasedAt) : "undated"}
                  </div>
                </div>
                <div
                  className="grid items-center gap-1 border-t border-line py-2.5"
                  style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
                >
                  <a
                    href={`#telling-${t.mediaId}`}
                    className={`truncate border px-1.5 py-1.5 text-[11.5px] text-bone hover:brightness-125 sm:px-2 sm:text-[12px] ${tone} ${
                      t.alternate ? "border-dashed" : ""
                    }`}
                    style={{
                      gridColumn: `${(start < 0 ? 0 : start) + 1} / ${(end < 0 ? cols - 1 : end) + 2}`,
                    }}
                    title={`${t.sourceName} covers ${t.span}`}
                  >
                    <span className="sr-only">
                      {t.sourceName}, aired {t.releasedAt ? fmtDay(t.releasedAt) : "undated"},
                      covers {t.span}:{" "}
                    </span>
                    <Redacted value={t.title} />
                  </a>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="narrator mt-4 mb-0 text-base sm:pl-[174px]">{story.orderNote}</p>
      {story.waveLines.length > 0 && (
        <p className="mt-3 mb-0 text-[13.5px] leading-relaxed text-bone-3 sm:pl-[174px]">
          {story.waveLines.join(" ")}
        </p>
      )}
    </div>
  );
}
