/**
 * A Story (ADR-0006) — the Case told as chapters, replacing the case dossier.
 *
 * The title card, the spoiler shield, story order against air order, the
 * chapters, and the reader's path through them. The dossier's coverage lanes
 * live on at the foot of the page as the case file.
 */
import { Link, createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import type { StoryPage } from "@/server/stories";
import type { StoryView } from "@/lib/story";
import { Loading } from "@/components/common";
import { CoverageStrip } from "@/components/convergence/CoverageStrip";
import { Letterbox } from "@/components/noir/Letterbox";
import { Redacted, hasSeal } from "@/components/noir/Redacted";
import { useAction } from "@/components/noir/useAction";
import { ChapterList } from "@/components/story/ChapterList";
import { StoryVsAir } from "@/components/story/StoryVsAir";
import { WatchOrder } from "@/components/story/WatchOrder";
import { phaseIndex } from "@/lib/chapters";
import { humanDays } from "@/lib/convergence";
import { ghostYear, letterboxGrade } from "@/lib/grade";
import { toCard } from "@/lib/shelf";
import { fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { setStoryAlertFn } from "@/server/alerts";
import {
  followStory,
  getStory,
  markStorySeen,
  setStoryShieldFn,
  setTellingWatched,
  unfollowStory,
} from "@/server/stories";

type Search = { shield?: "on" | "off" };

export const Route = createFileRoute("/stories/$caseId")({
  validateSearch: (s: Record<string, unknown>): Search =>
    s.shield === "on" || s.shield === "off" ? { shield: s.shield } : {},
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search }) => ({ shield: search.shield }),
  loader: async ({ params, deps }) => {
    const result = await getStory({ data: { caseId: params.caseId, shield: deps.shield } });
    // A merged-away Story forwards to its survivor, so old links keep working.
    if (result.kind === "moved") {
      throw redirect({
        to: "/stories/$caseId",
        params: { caseId: result.caseId },
        search: deps.shield ? { shield: deps.shield } : {},
        replace: true,
      });
    }
    if (result.kind === "missing") throw notFound();
    return result.page;
  },
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `${loaderData.story.title} — CrimeWeb` }] : [],
  }),
  pendingComponent: () => <Loading message="Rolling the opening titles…" />,
  component: StoryRoute,
});

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
const roman = (n: number) => ROMAN[n] ?? String(n);

function joinSources(sources: Array<string>) {
  if (sources.length <= 1) return sources[0] ?? "";
  return `${sources.slice(0, -1).join(", ")} and ${sources[sources.length - 1]}`;
}

function Facts({ story }: { story: StoryView }) {
  const p = story.progress;
  return (
    <dl className="m-0 grid grid-cols-2 gap-4 border-line-2 sm:border-l sm:pl-7 md:grid-cols-1">
      <div>
        <dt className="sr-only">Told</dt>
        <dd className="m-0 text-[12.5px] text-bone-3">
          <b className="block font-display text-[26px] leading-tight font-normal text-bone">
            {p.told} of {p.chapters}
          </b>
          chapters told on TV
        </dd>
      </div>
      <div>
        <dt className="sr-only">Seen</dt>
        <dd className="m-0 text-[12.5px] text-bone-3">
          <b className="block font-display text-[26px] leading-tight font-normal text-bone">
            {p.seen} of {p.chapters}
          </b>
          chapters you’ve seen
        </dd>
      </div>
      {story.spanDays !== null && story.spanDays > 0 && (
        <div>
          <dt className="sr-only">Span</dt>
          <dd className="m-0 text-[12.5px] text-bone-3">
            <b className="block font-display text-[26px] leading-tight font-normal text-bone tabular-nums">
              {humanDays(story.spanDays)}
            </b>
            between the first and latest tellings
          </dd>
        </div>
      )}
      <div>
        <dt className="sr-only">Ending</dt>
        <dd className="m-0 text-[12.5px] text-bone-3">
          <b className="block font-display text-[26px] leading-tight font-normal text-bone">
            {story.endingSealed ? (
              <>
                <span className="sr-only">How it ends is sealed</span>
                <span className="rd" style={{ width: "5em" }} aria-hidden />
              </>
            ) : story.ended ? (
              "Ending told"
            ) : (
              "Still open"
            )}
          </b>
          {story.endingSealed
            ? "how it ends — past your place"
            : story.ended
              ? "a programme has told how it ends"
              : "no programme has told the ending"}
        </dd>
      </div>
    </dl>
  );
}

function ShieldBar({ page, onSet }: { page: StoryPage; onSet: (on: boolean | null) => void }) {
  const { story } = page;
  const sealedCount =
    story.chapters.filter((ch) => ch.sealed).length + story.order.filter((t) => t.sealed).length;
  const revealed = !story.shield;
  const inherited = page.storyShield === null && !page.visitOverride;
  return (
    <section
      aria-labelledby="shield-title"
      className={`mt-10 grid items-center gap-5 border px-5 py-5 sm:grid-cols-[46px_1fr_auto] sm:gap-6 sm:px-7 ${
        revealed
          ? "border-crimson-2/40 bg-[linear-gradient(90deg,rgb(192_57_43/0.1),transparent)]"
          : "border-sodium/35 bg-[linear-gradient(90deg,rgb(227_162_59/0.08),transparent)]"
      }`}
    >
      <svg
        viewBox="0 0 46 52"
        fill="none"
        className="hidden h-[52px] w-[46px] sm:block"
        aria-hidden
      >
        <path
          d="M23 2 43 9v16c0 13-9 21-20 25C12 46 3 38 3 25V9z"
          stroke="var(--color-sodium)"
          strokeWidth="1.5"
        />
        {revealed ? (
          <path d="M15 15l16 22" stroke="var(--color-crimson-2)" strokeWidth="1.5" />
        ) : (
          <path d="M14 26h18" stroke="var(--color-sodium)" strokeWidth="5" />
        )}
      </svg>
      <div>
        <h2 id="shield-title" className="display text-[24px] sm:text-[26px]">
          {revealed ? "Shield down. Everything is on the table." : "The spoiler shield is up."}
        </h2>
        <p className="mt-1.5 mb-0 text-sm text-bone-2">
          {revealed
            ? "Highlighted passages are what the shield would hold back past your place in the story."
            : story.progress.watched === 0
              ? `Nothing watched yet, so everything past Chapter I is sealed${
                  sealedCount > 0 ? "" : " — though nothing here gives the ending away"
                }. Mark a telling watched and the story opens up to there.`
              : `You’ve seen through Chapter ${roman(story.place + 1)}. Chapter names, outcomes and the accused past that stay sealed until you mark the next telling watched.`}
        </p>
        <p className="mt-1.5 mb-0 text-xs text-bone-3">
          {page.visitOverride
            ? "For this visit only — from the link you followed."
            : inherited
              ? `Following your own setting (shield ${page.shieldDefault ? "on" : "off"} everywhere).`
              : "Saved for this story."}
          {!inherited && (
            <>
              {" "}
              <button
                type="button"
                onClick={() => onSet(null)}
                className="text-bone-2 underline underline-offset-2 hover:text-bone"
              >
                Use my setting
              </button>
            </>
          )}
        </p>
      </div>
      <div role="group" aria-label="Spoiler shield for this story" className="flex">
        <button
          type="button"
          aria-pressed={story.shield}
          onClick={() => onSet(true)}
          className={`btn btn-sm !min-h-10 !px-4 ${story.shield ? "btn-sodium" : ""}`}
        >
          Shield on
        </button>
        <button
          type="button"
          aria-pressed={!story.shield}
          onClick={() => onSet(false)}
          className={`btn btn-sm !min-h-10 !px-4 ${!story.shield ? "btn-crimson" : ""}`}
        >
          Shield off
        </button>
      </div>
    </section>
  );
}

function Arc({ story }: { story: StoryView }) {
  return (
    <ol
      className="mt-8 grid list-none gap-2 p-0"
      style={{ gridTemplateColumns: `repeat(${story.chapters.length}, minmax(0, 1fr))` }}
      aria-label="Your place in the story"
    >
      {story.chapters.map((ch, i) => {
        const here = story.progress.watched > 0 && i === story.place;
        const tone =
          ch.state === "seen"
            ? here
              ? "border-bone"
              : "border-sodium"
            : ch.state === "untold"
              ? "border-dashed border-line-2"
              : "border-line-2";
        return (
          <li key={ch.phase} className={`min-w-0 border-t-[3px] pt-2.5 ${tone}`}>
            <span className="label block !text-[9.5px] !tracking-[0.14em]">
              {ch.numeral}
              <span className="hidden sm:inline">
                {here
                  ? " · you are here"
                  : ch.isNext
                    ? " · up next"
                    : ch.state === "seen"
                      ? " · seen"
                      : ""}
              </span>
              <span className="sr-only sm:hidden">
                {" "}
                <Redacted value={ch.title} />
              </span>
            </span>
            <b className="mt-1 hidden truncate font-display text-[15px] font-normal sm:block sm:text-[19px]">
              <Redacted value={ch.title} />
            </b>
          </li>
        );
      })}
    </ol>
  );
}

function StoryRoute() {
  const page = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const { busy, error, run } = useAction();
  const { story } = page;
  const card = toCard(story);
  const next = story.next;
  const nextChapter = story.chapters.find((ch) => ch.isNext);

  // Opening the Story clears its "new chapter" marks for next time. The marks
  // on THIS render came from the previous visit, so they stay visible now.
  useEffect(() => {
    if (story.following) void markStorySeen({ data: story.id }).catch(() => {});
  }, [story.id, story.following]);

  // Saved per story, followed or not. A `?shield=` link is a one-visit
  // override; choosing a setting here replaces it.
  const setShield = (on: boolean | null) =>
    void run("shield", async () => {
      await setStoryShieldFn({ data: { caseId: story.id, shield: on } });
      if (page.visitOverride) await navigate({ search: {}, replace: true });
    });

  const toggleFollow = () =>
    void run("follow", () =>
      story.following ? unfollowStory({ data: story.id }) : followStory({ data: story.id }),
    );

  const markWatched = (mediaId: string, watched: boolean) =>
    void run(mediaId, () => setTellingWatched({ data: { mediaId, watched } }));

  const anySealed =
    story.shield &&
    (story.chapters.some((ch) => ch.sealed) || story.order.some((t) => hasSeal(t.overview)));

  return (
    <>
      <Letterbox
        grade={letterboxGrade(story.id)}
        ghost={ghostYear(story.occurredYear, story.latestAt) || "?"}
        cropTop={[
          `Story · ${story.title}`,
          story.newCount > 0 && story.latestAt
            ? `Updated ${fmtDay(story.latestAt)} — new chapter`
            : story.shield && anySealed
              ? `Sealed past Chapter ${roman(story.place + 1)}`
              : story.shield
                ? "Shield up"
                : "Everything revealed",
        ]}
      >
        <div className="grid min-h-[380px] items-end gap-8 px-[18px] pt-14 pb-10 sm:px-10 md:min-h-[430px] md:grid-cols-[1.4fr_0.6fr] md:gap-10 md:px-16 md:pt-20 md:pb-14">
          <div className="min-w-0">
            <div className="label label-sodium">
              {story.following
                ? `Following · ${story.progress.seen} of ${story.progress.chapters} chapters seen`
                : `A story in ${story.progress.chapters} chapters`}
              {story.sources.length > 0 && ` · told by ${joinSources(story.sources)}`}
            </div>
            <h1 className="display mt-3.5 text-[44px] text-balance sm:text-[72px] lg:text-[96px]">
              {story.title}
            </h1>
            <div className="mt-4 font-label text-[11px] tracking-[0.24em] text-bone-2 uppercase sm:text-[12px]">
              {[story.location ?? "Location unrecorded", story.occurredYear]
                .filter(Boolean)
                .join(" · ")}
              {story.isProvisional && (
                <span className="tag tag-sodium ml-3 align-middle">Provisional</span>
              )}
            </div>
            {(story.summary || card.logline.length > 0) && (
              <p className="narrator mt-4 mb-0 max-w-[640px] text-lg leading-snug sm:text-[21px]">
                {story.summary ?? <Redacted value={card.logline} />}
              </p>
            )}
            <div className="mt-7 flex flex-wrap gap-2.5">
              {next && (
                <a href={`#telling-${next.mediaId}`} className="btn btn-sodium">
                  <span className="tri" aria-hidden />
                  {story.progress.watched === 0
                    ? "Start from Chapter I"
                    : `Watch Chapter ${nextChapter?.numeral ?? ""}`.trim()}
                </a>
              )}
              <button
                type="button"
                className={`btn ${story.following ? "" : "btn-primary"}`}
                disabled={busy === "follow"}
                aria-pressed={story.following}
                onClick={toggleFollow}
              >
                {story.following ? "✓ Following" : "+ Follow this story"}
              </button>
              {(story.recap || story.previously.length > 0) && next && (
                <a href="#previously" className="btn">
                  Previously on…
                </a>
              )}
            </div>
            {error && (
              <p role="alert" className="mt-3 text-sm text-crimson-2">
                {error}
              </p>
            )}
          </div>
          <Facts story={story} />
        </div>
      </Letterbox>

      <div className="mx-auto max-w-[1320px] px-[18px] sm:px-10">
        <ShieldBar page={page} onSet={setShield} />
        <Arc story={story} />

        {(story.recap || story.previously.length > 0) && next && (
          <section id="previously" aria-labelledby="prev-title" className="mt-14 scroll-mt-24">
            <div className="flex flex-wrap items-baseline gap-4">
              <h2 id="prev-title" className="display text-[30px] sm:text-[36px]">
                Previously on…
              </h2>
              <em className="narrator">
                {story.recap
                  ? `the story up to Chapter ${roman(phaseIndex(story.recap.through) + 1)}, where you are — nothing past it`
                  : "written only from what you’ve already watched"}
              </em>
            </div>
            {story.recap && (
              <p className="narrator mt-5 mb-0 max-w-[760px] text-[19px] leading-relaxed text-bone sm:text-[21px]">
                <Redacted value={story.recap.text} />
              </p>
            )}
            {story.previously.length > 0 &&
              (story.recap ? (
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer text-bone-3 hover:text-bone-2">
                    In the synopses’ own words
                  </summary>
                  <PreviouslyList story={story} />
                </details>
              ) : (
                <PreviouslyList story={story} />
              ))}
            {next && (
              <p className="mt-5 mb-0 text-sm text-bone-2">
                Next: <b className="font-normal text-bone">{next.sourceName}</b> ·{" "}
                <Redacted value={next.title} /> — Chapter {nextChapter?.numeral}
                {nextChapter && (
                  <>
                    , <Redacted value={nextChapter.title} />
                  </>
                )}
                .
              </p>
            )}
          </section>
        )}

        {story.order.length > 1 && (
          <section aria-labelledby="order-title">
            <div className="mt-16 mb-5 flex flex-wrap items-baseline gap-4">
              <h2 id="order-title" className="display text-[30px] sm:text-[36px]">
                {story.ordersDiffer ? "Story order, not air order" : "As it aired, as it happened"}
              </h2>
              {story.ordersDiffer && (
                <em className="narrator">the order they aired isn’t the order it happened</em>
              )}
            </div>
            <StoryVsAir story={story} />
          </section>
        )}

        <div className="grid items-start gap-14 lg:grid-cols-[1fr_400px]">
          <section aria-labelledby="chapters-title">
            <div className="mt-16 mb-5 flex flex-wrap items-baseline gap-4">
              <h2 id="chapters-title" className="display text-[30px] sm:text-[36px]">
                The chapters
              </h2>
              <em className="narrator">
                {story.narratedBy.ai || story.narratedBy.human
                  ? "written from each telling’s published synopsis"
                  : "drawn from each telling’s published synopsis"}
              </em>
            </div>
            <ChapterList story={story} />
            {(story.narratedBy.ai || story.narratedBy.human) && (
              <p className="mt-2 border-t border-line pt-4 text-[12px] text-bone-3">
                {story.narratedBy.ai
                  ? "Chapter titles and lines are drafted by AI from the synopses, then checked against the spoiler shield"
                  : "Chapter titles and lines are written by the editors"}
                {story.narratedBy.human && story.narratedBy.ai && ", with an editor’s changes"}.{" "}
                <Link
                  to="/narration/$caseId"
                  params={{ caseId: story.id }}
                  className="text-bone-2 underline underline-offset-2 hover:text-bone"
                >
                  Edit in the Cutting Room
                </Link>
              </p>
            )}
          </section>

          <aside aria-labelledby="path-title" className="lg:sticky lg:top-[88px] lg:mt-16">
            <h2 id="path-title" className="display mb-5 text-[28px]">
              Watch it in order
            </h2>
            <div className="border border-line-2 bg-ink-2">
              <header className="border-b border-line px-5 pt-[18px] pb-3.5">
                <div className="label">
                  {story.order.length} {story.order.length === 1 ? "telling" : "tellings"} ·{" "}
                  {story.sources.length} {story.sources.length === 1 ? "programme" : "programmes"}
                </div>
                <h3 className="display mt-1 text-[24px]">Your path through the story</h3>
              </header>
              {story.order.length > 0 ? (
                <WatchOrder story={story} busy={busy} onWatched={markWatched} />
              ) : (
                <p className="m-0 px-5 py-5 text-sm text-bone-3">
                  No confirmed telling yet. Unconfirmed links wait in the Cutting Room.
                </p>
              )}
              <footer className="px-5 py-4 text-[12px] text-bone-3">
                Where to watch needs streaming data; for now, the order is the guide.
              </footer>
            </div>

            {page.alerts && (
              <TellMeWhen
                caseId={story.id}
                alerts={page.alerts}
                busy={busy}
                onSet={(kind, on) =>
                  void run(`alert-${kind}`, () =>
                    setStoryAlertFn({ data: { caseId: story.id, kind, on } }),
                  )
                }
              />
            )}

            {story.people.length > 0 && (
              <div className="mt-5 border border-line px-5 py-4 text-[13.5px]">
                <div className="label pb-2.5">In this story</div>
                <ul className="m-0 list-none p-0">
                  {story.people.map((p, i) => (
                    <li
                      key={i}
                      className="flex justify-between gap-4 border-b border-line py-1.5 last:border-0"
                    >
                      <span>
                        <Redacted value={p.name} />
                      </span>
                      <span className="text-bone-3">{p.role}</span>
                    </li>
                  ))}
                </ul>
                <a href="#case-file" className="mt-2 inline-block text-sodium-2 hover:text-sodium">
                  Open the case file ↓
                </a>
              </div>
            )}
          </aside>
        </div>

        <CaseFile page={page} />
      </div>
    </>
  );
}

/** Per-story "tell me when" toggles (ADR-0008), for a followed Story. */
function TellMeWhen({
  alerts,
  busy,
  onSet,
}: {
  caseId: string;
  alerts: NonNullable<StoryPage["alerts"]>;
  busy: string | null;
  onSet: (kind: "new_chapter" | "broke_wide" | "ending", on: boolean) => void;
}) {
  const rows = [
    ["new_chapter", "A new chapter airs", alerts.newChapter],
    ["broke_wide", "It breaks wide", alerts.brokeWide],
    ["ending", "An ending arrives", alerts.ending],
  ] as const;
  return (
    <section
      aria-labelledby="tmw-title"
      className="mt-5 border border-line px-5 py-4 text-[13.5px]"
    >
      <h3 id="tmw-title" className="label pb-2.5">
        Tell me when
      </h3>
      {alerts.allOff ? (
        <p className="m-0 text-bone-3">
          Alerts are off everywhere.{" "}
          <Link to="/settings" className="text-bone-2 underline underline-offset-2 hover:text-bone">
            Turn them on in settings
          </Link>
          .
        </p>
      ) : (
        <ul className="m-0 list-none space-y-2 p-0">
          {rows.map(([kind, label, on]) => (
            <li key={kind}>
              <label className="flex items-center justify-between gap-4">
                <span className="text-bone-2">{label}</span>
                <input
                  type="checkbox"
                  className="switch"
                  checked={on}
                  disabled={busy === `alert-${kind}`}
                  onChange={(e) => onSet(kind, e.target.checked)}
                />
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2.5 mb-0 text-[11.5px] text-bone-3">
        Alerts name the story and the programme, never what happens.{" "}
        <Link to="/settings" className="underline underline-offset-2 hover:text-bone">
          Devices and quiet hours
        </Link>
      </p>
    </section>
  );
}

function PreviouslyList({ story }: { story: StoryView }) {
  return (
    <ol className="mt-5 grid list-none gap-4 p-0 md:grid-cols-2">
      {story.previously.map((p) => (
        <li key={p.title} className="border-l-2 border-sodium/50 pl-4">
          <div className="src">
            {p.sourceName} · <i className="normal-case">{p.title}</i>
          </div>
          <p className="narrator mt-1.5 mb-0 text-[17px] leading-relaxed">{p.line}</p>
        </li>
      ))}
    </ol>
  );
}

function CaseFile({ page }: { page: StoryPage }) {
  const { story, caseFile } = page;
  const sources = new Set(caseFile.points.map((p) => p.sourceName)).size;
  return (
    <section id="case-file" aria-labelledby="file-title" className="mt-20 scroll-mt-24">
      <div className="mb-5 flex flex-wrap items-baseline gap-4 border-b border-line pb-3">
        <h2 id="file-title" className="display text-[26px] sm:text-[30px]">
          The case file
        </h2>
        <em className="narrator">every programme, on one clock</em>
      </div>
      {caseFile.points.length > 0 ? (
        <>
          <CoverageStrip
            label={`Coverage of ${story.title} by ${sources} programmes over time`}
            points={caseFile.points}
            bands={caseFile.waves.map((w) => ({
              start: w.start,
              end: w.end,
              converged: w.convergedAt !== null,
            }))}
          />
          <p className="mt-2 text-[11px] text-bone-3">
            Shaded bands are waves — coverage with no gap over 90 days. Red bands broke wide. Hollow
            marks are unconfirmed links, which don’t count until confirmed.
          </p>
        </>
      ) : (
        <p className="text-sm text-bone-3">No dated coverage to plot yet.</p>
      )}

      {story.unconfirmed.length > 0 && (
        <div className="mt-8">
          <div className="label">Unconfirmed tellings</div>
          <p className="mt-1 text-sm text-bone-3">
            Linked by extraction, not yet checked. They join the watch order once confirmed in{" "}
            <Link to="/review" className="text-bone-2 underline underline-offset-2 hover:text-bone">
              the Cutting Room
            </Link>
            .
          </p>
          <ul className="mt-3 list-none divide-y divide-line p-0">
            {story.unconfirmed.map((t) => (
              <li key={t.mediaId} className="py-3">
                <div className="src">
                  {t.sourceName} · {t.releasedAt ? fmtDay(t.releasedAt) : "undated"}
                </div>
                <p className="m-0 mt-0.5 text-bone">
                  <Redacted value={t.title} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
