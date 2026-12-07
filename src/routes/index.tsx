/**
 * Now Following — the home shelf (ADR-0006).
 *
 * The story you're in the middle of, new chapters in stories you follow, the
 * rest of what you follow, then discovery: the nights stories broke wide,
 * stories just premiered, and stories still waiting for an ending. Everything
 * here is already shielded for the reader on the server.
 *
 * The chronological coverage feed that used to live here is now The Reel.
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { StoryCard as Card, NewChapter } from "@/lib/shelf";
import type { StoryView } from "@/lib/story";
import { Loading } from "@/components/common";
import { Letterbox } from "@/components/noir/Letterbox";
import { toPlainText } from "@/lib/spoiler-shield";
import { Redacted } from "@/components/noir/Redacted";
import { Logline, StoryCard, TitleCard } from "@/components/noir/StoryCard";
import { useAction } from "@/components/noir/useAction";
import { ghostYear, letterboxGrade } from "@/lib/grade";
import { fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { followStory, getNowFollowing } from "@/server/stories";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async () => await getNowFollowing(),
  pendingComponent: () => <Loading message="Dimming the lights…" />,
  component: NowFollowing,
});

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];

function ShelfHead({
  title,
  aside,
  right,
  id,
}: {
  title: string;
  aside?: string;
  right?: ReactNode;
  id: string;
}) {
  return (
    <div className="mb-[18px] flex items-baseline justify-between gap-4 border-b border-line pb-3">
      <h2 id={id} className="display text-[23px] sm:text-[30px]">
        {title}
        {aside && (
          <em className="narrator ml-3.5 hidden align-middle text-[17px] text-bone-3 sm:inline">
            {aside}
          </em>
        )}
      </h2>
      {right && <span className="label shrink-0">{right}</span>}
    </div>
  );
}

function Shelf({
  id,
  title,
  aside,
  right,
  children,
}: {
  id: string;
  title: string;
  aside?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-10 sm:mt-14" aria-labelledby={id}>
      <ShelfHead id={id} title={title} aside={aside} right={right} />
      {children}
    </section>
  );
}

function Hero({
  story,
  card,
  mode,
  followingCount,
}: {
  story: StoryView;
  card: Card;
  mode: "continue" | "featured";
  followingCount: number;
}) {
  const { busy, run } = useAction();
  const next = story.next;
  const nextChapter = story.chapters.find((ch) => ch.isNext);
  const where = [
    story.location,
    story.occurredYear,
    story.sources.length > 0 ? story.sources.join(" → ") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Letterbox
      grade={letterboxGrade(story.id)}
      ghost={ghostYear(story.occurredYear, story.latestAt)}
      leak="rgb(140 190 220 / 0.14)"
      cropTop={["CrimeWeb", "2.39 : 1"]}
      cropBottom={[
        mode === "continue"
          ? `Story 01 of ${followingCount} you follow`
          : "Start here · it broke wide",
        story.shield && story.chapters.some((ch) => ch.sealed)
          ? `Shield hides everything past Chapter ${ROMAN[story.place + 1]}`
          : "Shield up",
      ]}
    >
      <div className="grid md:min-h-[470px] md:grid-cols-[1.25fr_0.75fr]">
        <div className="flex flex-col justify-end px-[18px] pt-11 sm:px-10 md:py-14 md:pl-16">
          <div className="label label-sodium">
            {mode === "continue"
              ? `Continue following · ${card.progressLabel}`
              : "Start here · two programmes, one story"}
          </div>
          <h1 className="display mt-3.5 max-w-[760px] text-[46px] text-balance sm:text-[72px] lg:text-[92px]">
            {story.title}
          </h1>
          {where && (
            <div className="mt-4 font-label text-[10px] tracking-[0.2em] text-bone-2 uppercase sm:text-[12px] sm:tracking-[0.24em]">
              {where}
            </div>
          )}
          {card.logline.length > 0 && (
            <p className="narrator mt-4 mb-0 hidden max-w-[620px] text-[21px] leading-snug sm:block">
              <Redacted value={card.logline} />
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-8">
            {next && (
              <Link
                to="/stories/$caseId"
                params={{ caseId: story.id }}
                hash={`telling-${next.mediaId}`}
                className="btn btn-sodium"
              >
                <span className="tri" aria-hidden />
                {story.progress.watched === 0 ? "Start from Chapter I" : "Watch next"}
              </Link>
            )}
            {mode === "featured" && !story.following && (
              <button
                type="button"
                className="btn hidden sm:inline-flex"
                disabled={busy === "follow"}
                onClick={() => void run("follow", () => followStory({ data: story.id }))}
              >
                + Follow this story
              </button>
            )}
            {story.previously.length > 0 && (
              <Link
                to="/stories/$caseId"
                params={{ caseId: story.id }}
                hash="previously"
                className="btn hidden sm:inline-flex"
              >
                Previously on…
              </Link>
            )}
            <Link
              to="/stories/$caseId"
              params={{ caseId: story.id }}
              className="btn hidden sm:inline-flex"
            >
              The whole story
            </Link>
          </div>
        </div>

        {next && (
          <div className="flex flex-col justify-end px-[18px] pt-[18px] pb-[22px] sm:px-10 md:py-14 md:pr-14 md:pl-0">
            <div className="border border-line-2 bg-ink/70 p-4 backdrop-blur-sm sm:p-[22px]">
              <div className="label">Up next · story order</div>
              <h3 className="display mt-2 mb-1 text-[24px] sm:text-[30px]">
                <Redacted value={next.title} />
              </h3>
              <div className="narrator text-[15px]">
                Chapter {nextChapter?.numeral} —{" "}
                {nextChapter ? <Redacted value={nextChapter.title} /> : null}
              </div>
              <div className="mt-3.5 hidden gap-[18px] border-t border-line pt-3.5 text-[12.5px] text-bone-3 sm:flex">
                <div>
                  <b className="block text-[13.5px] font-medium text-bone">{next.sourceName}</b>
                  Programme
                </div>
                {next.releasedAt && (
                  <div>
                    <b className="block text-[13.5px] font-medium text-bone tabular-nums">
                      {fmtDay(next.releasedAt)}
                    </b>
                    Aired
                  </div>
                )}
                <div>
                  <b className="block text-[13.5px] font-medium text-bone">{next.span}</b>
                  Covers
                </div>
              </div>
              <ol
                className="mt-[18px] flex list-none gap-1.5 p-0"
                aria-label={`${story.progress.seen} of ${story.progress.chapters} chapters seen`}
              >
                {story.chapters.map((ch) => (
                  <li key={ch.phase} className="min-w-0 flex-1">
                    <i
                      className={`block h-[3px] ${
                        ch.state === "seen"
                          ? "bg-sodium"
                          : ch.isNext
                            ? "bg-bone/20 shadow-[0_0_0_1px_var(--color-sodium)]"
                            : "bg-bone/20"
                      }`}
                    />
                    <span
                      // Written chapter titles run longer than the strip, so
                      // they wrap to two lines; anything longer is a hover
                      // away (sealed stays sealed).
                      title={`${ch.numeral} · ${toPlainText(ch.title)}`}
                      className={`mt-[7px] hidden font-label text-[9.5px] leading-[1.35] tracking-[0.12em] break-words uppercase sm:line-clamp-2 ${
                        ch.state === "seen"
                          ? "text-bone-2"
                          : ch.isNext
                            ? "text-sodium-2"
                            : "text-bone-3"
                      }`}
                    >
                      {ch.numeral} · <Redacted value={ch.title} />
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </Letterbox>
  );
}

function NewChapterFeature({ item }: { item: NewChapter }) {
  const { card, telling, path, untold } = item;
  return (
    <div className="grid items-center gap-5 border border-line border-l-[3px] border-l-crimson bg-[linear-gradient(90deg,rgb(192_57_43/0.09),transparent_70%)] p-[18px] md:grid-cols-[1.1fr_1fr] md:gap-10 md:p-[34px]">
      <Link to="/stories/$caseId" params={{ caseId: card.id }} className="card-link block">
        <TitleCard
          id={card.id}
          title={card.title}
          year={telling.releasedAt?.slice(0, 4) ?? ""}
          kicker={
            <span className="tag tag-new">{telling.alternate ? "New telling" : "New chapter"}</span>
          }
          pips={card.pips}
          titleSize={34}
          className="md:!aspect-[2.39/1]"
        />
      </Link>
      <div>
        <div className="label label-crimson">
          {telling.sourceName} · <Redacted value={telling.title} />
          {telling.releasedAt && ` · Aired ${fmtDay(telling.releasedAt)}`}
        </div>
        <h3 className="display mt-2.5 mb-3 text-[30px] sm:text-[44px]">
          {telling.alternate
            ? "Told again."
            : card.newGoesEarlier
              ? "The story just got a beginning."
              : "The story moved on."}
        </h3>
        <p className="narrator m-0 mb-3 text-[17px]">
          {telling.alternate
            ? `${telling.sourceName} retells ${telling.span} — ground you’ve already covered. An alternate angle, not a new step in your watch order.`
            : card.newGoesEarlier
              ? `${telling.sourceName} goes back further than anything you’ve watched. It slots in at the start of your watch order.`
              : `${telling.sourceName} picks it up at ${telling.span}. It’s next in your watch order.`}
        </p>
        <ol className="my-[18px] flex list-none flex-wrap items-center gap-2.5 p-0 text-[12px] sm:text-[13px]">
          {path.map((p, i) => (
            <li key={i} className="flex items-center gap-2.5">
              {i > 0 && (
                <span className="text-bone-4" aria-hidden>
                  →
                </span>
              )}
              <span
                className={`border px-2.5 py-2 ${
                  p.isNew
                    ? "border-crimson-2 bg-crimson/15 text-white"
                    : "border-line-2 text-bone-2"
                } ${p.alternate ? "border-dashed" : ""}`}
              >
                {p.alternate ? "alt" : i + 1} · <Redacted value={p.title} />{" "}
                <small>
                  {p.isNew
                    ? p.alternate
                      ? "(new · alternate)"
                      : "(new)"
                    : p.watched
                      ? "✓ watched"
                      : ""}
                </small>
              </span>
            </li>
          ))}
          {untold.length > 0 && (
            <li className="flex items-center gap-2.5">
              <span className="text-bone-4" aria-hidden>
                →
              </span>
              <span className="border border-dashed border-line-2 px-2.5 py-2 text-bone-3">
                Ch. {untold.join(", ")} · untold
              </span>
            </li>
          )}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/stories/$caseId"
            params={{ caseId: card.id }}
            hash={`telling-${telling.mediaId}`}
            className="btn btn-primary"
          >
            <span className="tri" aria-hidden /> {telling.alternate ? "See it" : "Watch it"}
          </Link>
          <Link to="/stories/$caseId" params={{ caseId: card.id }} className="btn">
            See the new watch order
          </Link>
        </div>
      </div>
    </div>
  );
}

function NowFollowing() {
  const shelf = Route.useLoaderData();
  const hero = shelf.hero ?? shelf.featured;

  return (
    <>
      {hero ? (
        <Hero
          story={hero.story}
          card={hero.card}
          mode={shelf.hero ? "continue" : "featured"}
          followingCount={shelf.followingCount}
        />
      ) : (
        <div className="mx-auto max-w-[1320px] px-[18px] pt-12 sm:px-10">
          <div className="label label-sodium">Now following</div>
          <h1 className="display mt-3 text-[44px] sm:text-[72px]">Every case is a story.</h1>
          <p className="narrator mt-3 max-w-2xl text-lg">
            {shelf.followingCount > 0
              ? "You’re caught up on everything you follow. Something will air."
              : "Follow a story and it lives here — in story order, with the ending sealed until you get there."}
          </p>
        </div>
      )}

      <div className="mx-auto max-w-[1320px] px-[18px] sm:px-10">
        <div className="hidden border-b border-line md:flex" role="list" aria-label="Bulletin">
          {[
            {
              n: shelf.newChapters.length,
              text:
                shelf.newChapters.length === 1
                  ? "story you follow has a new telling"
                  : "stories you follow have new tellings",
              em: shelf.newChapters.some((c) => c.card.newGoesEarlier)
                ? "— and one goes at the start"
                : undefined,
            },
            {
              n: shelf.premieres.length,
              text: "stories told once, so far",
              em: "— follow to hear when a second picks one up",
            },
            {
              n: shelf.brokeWideTotal,
              text: shelf.brokeWideTotal === 1 ? "story broke wide" : "stories broke wide",
              em: "— two programmes, one case",
            },
          ].map((b, i) => (
            <div
              key={i}
              role="listitem"
              className="flex flex-1 items-baseline gap-3.5 border-r border-line py-[18px] pl-6 first:pl-0 last:border-r-0"
            >
              <b className="font-display text-[34px] leading-none font-normal tabular-nums">
                {b.n}
              </b>
              <span className="text-[13.5px] text-bone-2">
                {b.text} {b.em && <em className="narrator text-bone-3">{b.em}</em>}
              </span>
            </div>
          ))}
        </div>

        {shelf.newChapters.length > 0 && (
          <Shelf
            id="new-title"
            title={
              shelf.newChapters.every((c) => c.telling.alternate)
                ? "A new telling aired"
                : "A new chapter aired"
            }
            aside="for a story you follow"
            right={`${shelf.newChapters.length} new`}
          >
            <div className="grid gap-5">
              {shelf.newChapters.map((item) => (
                <NewChapterFeature key={item.card.id} item={item} />
              ))}
            </div>
          </Shelf>
        )}

        <Shelf
          id="continue-title"
          title="Continue following"
          aside="picked up where you left off, in story order"
          right={
            shelf.following.length > 0
              ? `${shelf.following.length} ${shelf.following.length === 1 ? "story" : "stories"}`
              : undefined
          }
        >
          {shelf.following.length > 0 ? (
            <div className="shelf-row" role="list">
              {shelf.following.map((c) => (
                <div role="listitem" key={c.id}>
                  <StoryCard
                    card={c}
                    kicker={<span className="label">{c.progressLabel}</span>}
                    src={
                      c.next
                        ? `${c.progressLabel === "Not started" ? "Start here" : "Up next"} · ${c.next.sourceName}`
                        : "Caught up"
                    }
                    line={
                      c.next ? <Redacted value={c.next.title} /> : "You’ve seen every chapter told."
                    }
                    sub={
                      c.next ? (
                        <>
                          Chapter {c.next.numeral} — <Redacted value={c.next.chapter} />
                        </>
                      ) : c.ended ? (
                        "The ending has been told."
                      ) : (
                        "Waiting for the next chapter to air."
                      )
                    }
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="narrator m-0 text-lg">
              You don’t follow anything yet. Open a story below and follow it — it will wait here,
              in story order, with anything past your place sealed.
            </p>
          )}
        </Shelf>

        {shelf.brokeWide.length > 0 && (
          <Shelf
            id="wide-title"
            title="The night it broke wide"
            aside="when one programme’s story became everyone’s"
            right={
              <Link to="/broke-wide" search={{ period: "all" }} className="label-sodium">
                All {shelf.brokeWideTotal} →
              </Link>
            }
          >
            <div className="shelf-row shelf-row-5" role="list">
              {shelf.brokeWide.map((w) => (
                <div role="listitem" key={w.card.id}>
                  <StoryCard
                    card={w.card}
                    showPips={false}
                    kicker={<span className="tag tag-wide">{w.lagLabel}</span>}
                    badge={<span />}
                    src={w.relay}
                    sub={`Broke wide ${fmtDay(w.convergedAt)}`}
                  />
                </div>
              ))}
            </div>
          </Shelf>
        )}

        {shelf.premieres.length > 0 && (
          <Shelf
            id="premiere-title"
            title="Stories told once, so far"
            aside="one programme each — follow to hear when a second picks it up"
            right={`${shelf.premieres.length} latest`}
          >
            <div className="shelf-row shelf-row-5" role="list">
              {shelf.premieres.map((c) => (
                <div role="listitem" key={c.id}>
                  <StoryCard
                    card={c}
                    showPips={false}
                    kicker={
                      <span className="tag tag-open">
                        {c.tellings > 1 ? `${c.tellings} episodes` : "Pilot"}
                      </span>
                    }
                    src={`${c.sources[0]}${c.latestAt ? ` · ${fmtDay(c.latestAt)}` : ""}`}
                    sub={<Logline card={c} />}
                  />
                </div>
              ))}
            </div>
          </Shelf>
        )}

        {shelf.waiting.length > 0 && (
          <Shelf
            id="waiting-title"
            title="Stories still waiting for an ending"
            aside="no programme has told a final chapter"
            right="Unresolved"
          >
            <div className="shelf-row" role="list">
              {shelf.waiting.map((c) => (
                <div role="listitem" key={c.id}>
                  <StoryCard
                    card={c}
                    kicker={<span className="tag tag-sodium">Open case</span>}
                    badge={<span />}
                    src={`${c.sources.join(" · ")}${c.latestAt ? ` · ${fmtDay(c.latestAt)}` : ""}`}
                    sub={<Logline card={c} />}
                  />
                </div>
              ))}
            </div>
          </Shelf>
        )}
      </div>
    </>
  );
}
