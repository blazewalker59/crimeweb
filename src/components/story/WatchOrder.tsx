/**
 * Watch it in order: the reader's path through the Story, one telling per
 * step, sorted by what each covers rather than when it aired. Alternates —
 * tellings of chapters the path already covers — sit in place, unnumbered,
 * so nobody is nagged to watch the same chapter twice.
 */
import type { StoryView, TellingView } from "@/lib/story";
import { Redacted } from "@/components/noir/Redacted";
import { covers } from "@/lib/chapters";
import { fmtDay } from "@/lib/story";

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

function status(t: TellingView, isNext: boolean): { text: string; tone: string } {
  if (t.watched) return { text: "✓ Watched", tone: "text-sodium" };
  if (t.isNew && isNext) return { text: "New · Up next", tone: "text-crimson-2" };
  if (t.isNew) return { text: "New", tone: "text-crimson-2" };
  if (isNext) return { text: "Up next", tone: "text-sodium" };
  if (t.alternate) return { text: "Alternate angle", tone: "text-bone-3" };
  return { text: "", tone: "" };
}

interface Props {
  story: StoryView;
  busy: string | null;
  onWatched: (mediaId: string, watched: boolean) => void;
}

export function WatchOrder({ story, busy, onWatched }: Props) {
  let step = 0;
  return (
    <ol className="m-0 list-none p-0">
      {story.order.map((t) => {
        const isNext = story.next?.mediaId === t.mediaId;
        const n = t.alternate ? null : ++step;
        const st = status(t, isNext);
        return (
          <li
            key={t.mediaId}
            id={`telling-${t.mediaId}`}
            className={`grid scroll-mt-24 grid-cols-[34px_1fr] gap-3.5 border-b border-line px-5 py-[18px] ${
              isNext
                ? "bg-[linear-gradient(90deg,rgb(227_162_59/0.1),transparent)] shadow-[inset_3px_0_0_var(--color-sodium)]"
                : ""
            } ${t.alternate ? "opacity-80" : ""}`}
          >
            <div
              aria-hidden
              className={`font-display text-[34px] leading-none ${isNext ? "text-sodium" : "text-bone-3"}`}
            >
              {n ?? "·"}
            </div>
            <div className="min-w-0">
              <div className="src">
                {t.sourceName}
                {st.text && <span className={st.tone}> · {st.text}</span>}
              </div>
              <h4 className="mt-0.5 mb-0.5 font-serif text-lg font-normal">
                <Redacted value={t.title} />
              </h4>
              <div className="text-[12.5px] text-bone-3">
                {t.releasedAt ? `Aired ${fmtDay(t.releasedAt)}` : "Air date unknown"}
                {story.ordersDiffer && ` · aired ${ordinal(t.airRank)}`}
                {t.episodeLabel && ` · ${t.episodeLabel}`}
              </div>
              <div
                className="mt-2.5 flex items-center gap-[3px]"
                role="img"
                aria-label={`Covers ${t.span.replace("Ch.", "chapters")}`}
              >
                {story.chapters.map((ch) => (
                  <i
                    key={ch.phase}
                    className={`block h-1 w-[22px] ${
                      covers(t, ch.phase) ? (isNext ? "bg-sodium" : "bg-bone-2") : "bg-bone/10"
                    }`}
                  />
                ))}
                <span className="ml-2 font-label text-[9.5px] tracking-[0.14em] text-bone-3 uppercase">
                  {t.span}
                </span>
              </div>
              {t.overview.length > 0 && (
                <p className="mt-2.5 mb-0 line-clamp-4 text-[13px] leading-relaxed text-bone-2">
                  <Redacted value={t.overview} />
                </p>
              )}
              <button
                type="button"
                disabled={busy === t.mediaId}
                aria-pressed={t.watched}
                onClick={() => onWatched(t.mediaId, !t.watched)}
                className={`btn btn-sm mt-3 ${t.watched ? "" : isNext ? "btn-sodium" : ""}`}
              >
                {t.watched ? "✓ Watched · undo" : "Mark watched"}
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
