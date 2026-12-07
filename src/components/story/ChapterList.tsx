/**
 * The chapters of a Story, in story order. Each says who told it and whether
 * the reader has seen it; a chapter nobody has told is shown as untold rather
 * than skipped, because the gap is part of the story.
 */
import type { ChapterView, StoryView, TellingView } from "@/lib/story";
import { Redacted } from "@/components/noir/Redacted";
import { fmtDay } from "@/lib/story";

function chapterLabel(ch: ChapterView, story: StoryView, tellings: Array<TellingView>) {
  if (ch.sealed) return { text: ch.isNext ? "Up next · sealed" : "Sealed", tone: "" };
  if (ch.state === "untold") return { text: "Untold", tone: "" };
  if (ch.state === "skipped") return { text: "Passed over", tone: "" };
  const newOne = tellings.find((t) => t.isNew);
  if (newOne)
    return {
      text: `New chapter${newOne.releasedAt ? ` · arrived ${fmtDay(newOne.releasedAt)}` : ""}`,
      tone: "label-crimson",
    };
  if (ch.isNext) return { text: "Up next", tone: "label-sodium" };
  const sources = [...new Set(tellings.map((t) => t.sourceName))];
  if (ch.state === "seen") {
    const watched = [...new Set(tellings.filter((t) => t.watched).map((t) => t.sourceName))];
    const others = sources.filter((s) => !watched.includes(s));
    return {
      text: `Seen · ${watched.join(" · ")}${others.length ? ` · also told by ${others.join(", ")}` : ""}`,
      tone: "label-sodium",
    };
  }
  if (sources.length > 1)
    return {
      text: `Told ${sources.length === 2 ? "twice" : `${sources.length} times`}`,
      tone: "label-sodium",
    };
  return {
    text: story.progress.watched === 0 ? `Told by ${sources[0]}` : `Not yet seen · ${sources[0]}`,
    tone: "",
  };
}

function Untold({ ch, story }: { ch: ChapterView; story: StoryView }) {
  const isEnding = ch.phase === "verdict";
  return (
    <div className="mt-4 flex items-center gap-3.5 border border-dashed border-line-2 px-4 py-3.5 text-[13.5px] text-bone-3">
      {story.following && <span className="pill shrink-0">Following</span>}
      <span>
        {isEnding ? "No programme has told the ending." : "No programme has told this part yet."}{" "}
        {story.following
          ? "You'll see it here the night one does."
          : "Follow the story to see it here the night one does."}
      </span>
    </div>
  );
}

export function ChapterList({ story }: { story: StoryView }) {
  const byId = new Map(story.order.map((t) => [t.mediaId, t]));
  return (
    <ol className="m-0 list-none p-0">
      {story.chapters.map((ch) => {
        const tellings = ch.tellings.flatMap((id) => byId.get(id) ?? []);
        const label = chapterLabel(ch, story, tellings);
        const seen = ch.state === "seen";
        return (
          <li
            key={ch.phase}
            className="grid grid-cols-[56px_1fr] gap-4 border-t border-line py-7 sm:grid-cols-[92px_1fr] sm:gap-6"
          >
            <div
              aria-hidden
              className={`text-right font-display text-[44px] leading-[0.9] sm:text-[64px] ${
                seen ? "text-sodium" : ch.isNext && !ch.sealed ? "text-bone" : "text-bone-4"
              }`}
            >
              {ch.numeral}
            </div>
            <div className="min-w-0">
              <div className={`label ${label.tone}`}>{label.text}</div>
              <h3
                className={`display mt-1.5 mb-2 text-[28px] sm:text-[34px] ${
                  (ch.state === "untold" || ch.state === "skipped") && !ch.sealed
                    ? "text-bone-3"
                    : ""
                }`}
              >
                <span className="sr-only">Chapter {ch.numeral}: </span>
                <Redacted value={ch.title} />
              </h3>

              {ch.sealed ? (
                <p className="narrator m-0 text-[17px]">
                  What happens here is sealed until you’ve watched what comes before it.
                </p>
              ) : ch.state === "skipped" ? (
                <p className="narrator m-0 max-w-[620px] text-[17px] leading-relaxed">
                  {ch.phase === "trial"
                    ? "There was no trial. The story goes straight from the accused to the plea."
                    : "The story goes past this chapter without telling it."}
                </p>
              ) : ch.narration ? (
                <p className="narrator m-0 max-w-[620px] text-[17px] leading-relaxed">
                  <Redacted value={ch.narration} />
                  {ch.narratedBy && (
                    <span className="not-italic text-bone-3"> — as {ch.narratedBy} tells it</span>
                  )}
                </p>
              ) : ch.state !== "untold" ? (
                <p className="narrator m-0 text-[17px]">
                  Told in passing; no synopsis lingers here.
                </p>
              ) : null}

              {ch.state === "untold" && !ch.sealed && <Untold ch={ch} story={story} />}

              {tellings.length > 0 && !ch.sealed && (
                <ul className="mt-4 flex list-none flex-wrap gap-2 p-0" aria-label="Told in">
                  {tellings.map((t) => (
                    <li key={t.mediaId}>
                      <a
                        href={`#telling-${t.mediaId}`}
                        className={`inline-flex items-center gap-2.5 border px-3 py-2 text-[13px] text-bone-2 hover:text-bone ${
                          t.isNew
                            ? "border-crimson-2 bg-crimson/10"
                            : t.watched
                              ? "border-sodium/40"
                              : "border-line-2"
                        }`}
                      >
                        <b className="font-label text-[10.5px] font-medium tracking-[0.14em] text-bone uppercase">
                          {t.sourceName}
                        </b>
                        <Redacted value={t.title} />
                        {t.watched && (
                          <span className="font-label text-[10px] tracking-[0.12em] text-sodium uppercase">
                            ✓ watched
                          </span>
                        )}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
