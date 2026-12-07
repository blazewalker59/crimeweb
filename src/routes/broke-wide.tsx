/**
 * Broke Wide — the Convergence briefing (ADR-0004), retold (ADR-0006).
 *
 * Convergence is the signal the product exists to surface, and it is rare —
 * roughly one Case in twenty. Here it is the subject: the night a second
 * programme picked a story up, which telling of the shared chapter to watch,
 * and the ledger of who tends to open a story and who follows.
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import type { Period, SourceRecord } from "@/lib/convergence";
import type { Briefing, BriefingItem } from "@/server/briefing";
import { EmptyState, Loading } from "@/components/common";
import { Letterbox } from "@/components/noir/Letterbox";
import { Redacted } from "@/components/noir/Redacted";
import { TitleCard } from "@/components/noir/StoryCard";
import { useAction } from "@/components/noir/useAction";
import { humanDays, isPeriod } from "@/lib/convergence";
import { FILMS_SOURCE_NAME, fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { getBriefing } from "@/server/briefing";
import { followStory } from "@/server/stories";

const PERIOD_LABELS: Record<Period, string> = {
  "30d": "30 days",
  "90d": "90 days",
  "1y": "Year",
  all: "All time",
};

const PERIOD_PHRASE: Record<Period, string> = {
  "30d": "in the last 30 days",
  "90d": "in the last 90 days",
  "1y": "in the last year",
  all: "so far",
};

export const Route = createFileRoute("/broke-wide")({
  // No period in the URL means "open on something": the default window, or
  // the nearest wider one with content (the server decides and says so).
  validateSearch: (s: Record<string, unknown>): { period?: Period } =>
    isPeriod(s.period) ? { period: s.period } : {},
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search }) => ({ period: search.period }),
  loader: async ({ deps }) => await getBriefing({ data: deps.period }),
  head: () => ({ meta: [{ title: "Broke Wide — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Reading the wires…" />,
  component: BrokeWide,
});

function PeriodTabs({ current }: { current: Period }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Period">
      {(Object.keys(PERIOD_LABELS) as Array<Period>).map((p) => (
        <Link
          key={p}
          to="/broke-wide"
          search={{ period: p }}
          aria-current={current === p ? "page" : undefined}
          className={`pill ${current === p ? "pill-crimson" : "hover:text-bone"}`}
        >
          {PERIOD_LABELS[p]}
        </Link>
      ))}
    </nav>
  );
}

const lagOf = (item: BriefingItem) => item.arrivals[1]?.lagDays ?? 0;

function dateRange(item: BriefingItem) {
  return item.start === item.end
    ? fmtDay(item.start)
    : `${fmtDay(item.start)} – ${fmtDay(item.end)}`;
}

function MiniRelay({ item }: { item: BriefingItem }) {
  return (
    <ol
      className="mt-3 flex list-none flex-wrap items-center gap-y-2 p-0 font-label text-[10.5px] tracking-[0.12em] uppercase"
      aria-label="Order of tellings"
    >
      {item.arrivals.map((a, i) => (
        <li key={a.sourceId} className="flex items-center">
          {i > 0 && (
            <span className="relative mx-1 block w-12 border-t border-line-2 sm:w-16" aria-hidden>
              <span className="absolute -top-4 right-0 left-0 text-center text-[9.5px] text-bone-3 normal-case">
                {a.lagDays === 0 ? "same night" : humanDays(a.lagDays)}
              </span>
            </span>
          )}
          <b
            className={`border px-2 py-1 font-medium ${
              a.lagDays === 0
                ? "border-crimson-2 bg-crimson/20 text-white"
                : "border-line-2 text-bone"
            }`}
          >
            <span className="sr-only">
              {a.lagDays === 0 ? "Opened: " : `Followed ${humanDays(a.lagDays)} later: `}
            </span>
            {a.sourceName === FILMS_SOURCE_NAME ? "Film" : a.sourceName}
          </b>
        </li>
      ))}
    </ol>
  );
}

function Lead({ lead }: { lead: NonNullable<Briefing["lead"]> }) {
  const { item, story, pick } = lead;
  const { busy, run } = useAction();
  const byId = new Map(story.order.map((t) => [t.mediaId, t]));
  const lag = lagOf(item);
  const sealedHere =
    story.shield &&
    (story.chapters.some((ch) => ch.sealed) ||
      (pick?.picks ?? []).some((p) => byId.get(p.mediaId)?.sealed));

  return (
    <section
      aria-labelledby="lead-title"
      className="mt-10 grid border border-line md:mt-14 md:grid-cols-2"
    >
      <div className="border-b border-line bg-[linear-gradient(160deg,rgb(58_71_96/0.35),transparent_70%)] p-5 sm:p-[34px] md:border-r md:border-b-0">
        <div className="label label-crimson">
          Broke wide · {dateRange(item)} ·{" "}
          {lag === 0 ? "same night" : lag === 1 ? "1 day apart" : `${humanDays(lag)} apart`}
        </div>
        <h2 id="lead-title" className="display mt-2.5 mb-2 text-[36px] sm:text-[52px]">
          <Link to="/stories/$caseId" params={{ caseId: story.id }} className="hover:text-sodium-2">
            {story.title}
          </Link>
        </h2>
        <div className="label">
          {[story.location, story.occurredYear].filter(Boolean).join(" · ") ||
            "Location unrecorded"}
        </div>
        <p className="narrator mt-4 mb-0 text-[17px] leading-relaxed">
          {story.waveLines.join(" ")}
        </p>
        <MiniRelay item={item} />
        <ol className="mt-6 list-none p-0" aria-label="Chapters">
          {story.chapters.map((ch) => {
            const tellers = [
              ...new Set(ch.tellings.flatMap((id) => byId.get(id)?.sourceName ?? [])),
            ];
            const twice = pick?.chapter === ch.phase;
            return (
              <li
                key={ch.phase}
                className="grid grid-cols-[44px_1fr_auto] items-baseline gap-3 border-t border-line py-2.5 text-sm"
              >
                <span
                  className={`font-display text-[22px] ${twice ? "text-crimson-2" : "text-bone-3"}`}
                  aria-hidden
                >
                  {ch.numeral}
                </span>
                <span className={ch.state === "untold" && !ch.sealed ? "text-bone-3" : ""}>
                  <Redacted value={ch.title} />
                  {ch.state === "untold" && !ch.sealed && (
                    <em className="narrator"> — untold here</em>
                  )}
                  {ch.state === "skipped" && !ch.sealed && (
                    <em className="narrator"> — passed over</em>
                  )}
                </span>
                <span className={`text-xs ${twice ? "text-crimson-2" : "text-bone-3"}`}>
                  {ch.sealed || ch.state === "skipped"
                    ? ""
                    : twice
                      ? "told twice"
                      : tellers.join(" · ") || "needs court records"}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="p-5 sm:p-[34px]">
        {pick ? (
          <>
            <div className="label label-sodium">
              Chapter {pick.chapterNumeral} was told twice. Pick your telling.
            </div>
            <p className="mt-2.5 mb-0 text-[14.5px] text-bone-2">
              Both cover the same ground. The watch order keeps one on your path and the other as an
              alternate angle — it won’t nag you to watch both.
            </p>
            <ul className="mt-4 grid list-none gap-3.5 p-0 lg:grid-cols-2">
              {pick.picks.map((p) => {
                const t = byId.get(p.mediaId);
                if (!t) return null;
                return (
                  <li
                    key={p.mediaId}
                    className={`border p-[18px] ${
                      p.onPath
                        ? "border-sodium shadow-[inset_0_3px_0_var(--color-sodium)]"
                        : "border-line-2"
                    }`}
                  >
                    <div className={`src ${p.onPath ? "!text-sodium" : ""}`}>
                      {p.sourceName}
                      {p.releasedAt && ` · ${fmtDay(p.releasedAt)}`} ·{" "}
                      {p.onPath ? "In your path" : "Alternate angle"}
                    </div>
                    <h3 className="mt-2 mb-1.5 font-serif text-xl font-normal">
                      <Redacted value={t.title} />
                    </h3>
                    <p className="m-0 text-[13.5px] text-bone-2">
                      <Redacted value={t.overview} />
                    </p>
                    <p className="mt-3 mb-0 text-xs text-bone-3">{p.why}</p>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <div className="label label-sodium">Two tellings, two halves</div>
            <p className="mt-2.5 mb-0 text-[14.5px] text-bone-2">
              Each covers chapters the other doesn’t, so both stay on your path.
            </p>
            <ul className="mt-4 grid list-none gap-3.5 p-0">
              {story.order.map((t) => (
                <li key={t.mediaId} className="border border-line-2 p-[18px]">
                  <div className="src">
                    {t.sourceName} · {t.span}
                  </div>
                  <h3 className="mt-2 mb-1.5 font-serif text-xl font-normal">
                    <Redacted value={t.title} />
                  </h3>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-[22px] flex flex-wrap gap-2.5">
          <Link to="/stories/$caseId" params={{ caseId: story.id }} className="btn btn-sodium">
            <span className="tri" aria-hidden /> Start from Chapter I
          </Link>
          {!story.following && (
            <button
              type="button"
              className="btn"
              disabled={busy === "follow"}
              onClick={() => void run("follow", () => followStory({ data: story.id }))}
            >
              + Follow this story
            </button>
          )}
        </div>
        <p className="label mt-[22px] !leading-relaxed">
          {story.shield
            ? sealedHere
              ? "Shield on · anything past your place is sealed"
              : "Shield on · nothing here gives the ending away, so nothing is sealed"
            : "Shield off · highlighted passages are what it would hide"}
        </p>
      </div>
    </section>
  );
}

function Ledger({ records, period }: { records: Array<SourceRecord>; period: Period }) {
  const leader = records[0];
  return (
    <aside
      aria-labelledby="ledger-title"
      className="border border-line-2 bg-ink-2 p-[22px] lg:sticky lg:top-[88px]"
    >
      <div className="label">The ledger · {PERIOD_LABELS[period].toLowerCase()}</div>
      <h2 id="ledger-title" className="display mt-1.5 mb-1 text-[28px]">
        Who opens, who follows
      </h2>
      {leader && leader.led > 0 && (
        <p className="narrator mt-1 mb-1.5 text-[15px]">
          In this catalogue, {leader.sourceName} is the opening act
          {records.some((r) => r.followed > 0)
            ? "; the others arrive with the second telling."
            : "."}
        </p>
      )}
      <ul className="m-0 list-none p-0">
        {records.map((r) => (
          <li key={r.sourceId} className="grid grid-cols-[1fr_auto] border-t border-line py-3.5">
            <b className="font-label text-[13px] font-medium tracking-[0.14em] uppercase">
              {r.sourceName}
            </b>
            <span className="narrator text-[15px]">
              {r.led > 0 && `opened ${r.led}`}
              {r.led > 0 && r.followed > 0 && " · "}
              {r.followed > 0 &&
                `followed ${r.followed}${
                  r.medianLagDays !== null ? ` · median ${humanDays(r.medianLagDays)}` : ""
                }`}
            </span>
            <div className="col-span-2 mt-2 flex flex-wrap gap-[3px]" aria-hidden>
              {Array.from({ length: r.led }, (_, i) => (
                <i key={`l${i}`} className="block h-1.5 w-[22px] bg-crimson-2" />
              ))}
              {Array.from({ length: r.followed }, (_, i) => (
                <i key={`f${i}`} className="block h-1.5 w-[22px] bg-bone-3" />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 mb-0 text-xs text-bone-3">
        <span className="mr-1 inline-block h-1.5 w-2.5 bg-crimson-2" aria-hidden /> opened (a
        same-night tie counts for both) ·{" "}
        <span className="mr-1 inline-block h-1.5 w-2.5 bg-bone-3" aria-hidden /> followed
      </p>
    </aside>
  );
}

function BrokeWide() {
  const briefing = Route.useLoaderData();
  const { period, fellBackFrom, items, records, casesCovered, lead } = briefing;
  const convergedCases = new Set(items.map((i) => i.case.id)).size;
  const share = casesCovered > 0 ? Math.round((convergedCases / casesCovered) * 100) : 0;
  const keys = Object.keys(PERIOD_LABELS) as Array<Period>;
  const wider = keys.slice(keys.indexOf(period) + 1);

  return (
    <>
      <Letterbox
        grade="radial-gradient(ellipse at 75% 30%, #5a1d16 0%, #1a0907 50%, #050202 100%)"
        leak="rgb(232 100 90 / 0.2)"
        ghost="wide"
        cropTop={["CrimeWeb · Broke Wide", "Convergence, retold"]}
        cropBottom={["Two programmes · one case · 90 days", "2.39 : 1"]}
      >
        <div className="px-[18px] pt-12 pb-10 sm:px-10 md:px-16 md:pt-16 md:pb-14">
          <div className="label label-crimson">
            {items.length} {items.length === 1 ? "story" : "stories"} broke wide{" "}
            {PERIOD_PHRASE[period]}
          </div>
          {fellBackFrom && (
            <p className="narrator mt-2 mb-0 text-base text-bone-2">
              Nothing broke wide {PERIOD_PHRASE[fellBackFrom]}, so here’s{" "}
              {period === "all" ? "every time it has" : PERIOD_PHRASE[period].replace(/^in /, "")}.
            </p>
          )}
          <h1 className="display mt-3 text-[52px] sm:text-[100px]">
            The Night It
            <br />
            Broke Wide
          </h1>
          <p className="narrator mt-[18px] mb-0 max-w-[700px] text-lg leading-snug sm:text-[21px]">
            Most stories are told once, by one programme, and never again.
            {casesCovered > 0 &&
              ` Of the ${casesCovered} told ${PERIOD_PHRASE[period]}, ${share}% got a second telling within ninety days.`}{" "}
            That’s the night a story stops belonging to one show — and the best time to start
            following it.
          </p>
          <div className="mt-7">
            <PeriodTabs current={period} />
          </div>
        </div>
      </Letterbox>

      <div className="mx-auto max-w-[1320px] px-[18px] sm:px-10">
        {items.length === 0 ? (
          <EmptyState
            title={`Nothing broke wide ${PERIOD_PHRASE[period]}`}
            description={
              casesCovered > 0
                ? `${casesCovered} ${casesCovered === 1 ? "story was" : "stories were"} told, each by a single programme. It’s rare — roughly one story in twenty — so short periods are often quiet.`
                : "Nothing was told in this period yet. Ingest runs daily; confirmed links in the Cutting Room feed this page."
            }
            action={
              wider.length > 0 && (
                <div className="flex flex-wrap justify-center gap-2">
                  {wider.map((p) => (
                    <Link key={p} to="/broke-wide" search={{ period: p }} className="btn btn-sm">
                      Widen to {PERIOD_LABELS[p].toLowerCase()}
                    </Link>
                  ))}
                </div>
              )
            }
          />
        ) : (
          <>
            {lead && <Lead lead={lead} />}

            <div className="mt-16 grid items-start gap-14 lg:grid-cols-[1fr_380px]">
              <section aria-labelledby="all-title">
                <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
                  <h2 id="all-title" className="display text-[23px] sm:text-[30px]">
                    Every story that broke wide
                    <em className="narrator ml-3.5 hidden align-middle text-[17px] text-bone-3 sm:inline">
                      newest first · days between the first telling and the second
                    </em>
                  </h2>
                </div>
                <ol className="m-0 list-none p-0">
                  {items.map((item) => {
                    const lag = lagOf(item);
                    return (
                      <li
                        key={`${item.case.id}_${item.start}`}
                        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 border-b border-line py-[22px] sm:grid-cols-[210px_1fr_150px] sm:gap-[26px]"
                      >
                        <Link
                          to="/stories/$caseId"
                          params={{ caseId: item.case.id }}
                          className="card-link col-span-2 hidden sm:col-span-1 sm:block"
                          tabIndex={-1}
                          aria-hidden
                        >
                          <TitleCard
                            id={item.case.id}
                            title={item.case.displayTitle.replace(
                              /^(Murder|Death|Killing|Poisoning) of /,
                              "",
                            )}
                            year=""
                            titleSize={18}
                          />
                        </Link>
                        <div className="min-w-0">
                          <div className="label">
                            {fmtDay(item.convergedAt)}
                            {item.revivalAfterDays !== null &&
                              ` · revived after ${humanDays(item.revivalAfterDays)} quiet`}
                          </div>
                          <h3 className="display mt-1 mb-1 text-[22px] sm:text-[26px]">
                            <Link
                              to="/stories/$caseId"
                              params={{ caseId: item.case.id }}
                              className="hover:text-sodium-2"
                            >
                              {item.case.displayTitle}
                            </Link>
                            {item.following && (
                              <span className="tag tag-sodium ml-2.5 align-middle">Following</span>
                            )}
                          </h3>
                          {item.logline.length > 0 && (
                            <p className="m-0 text-sm text-bone-2">
                              <Redacted value={item.logline} />
                            </p>
                          )}
                          <MiniRelay item={item} />
                        </div>
                        <div className="self-start text-right font-display text-[30px] leading-none tabular-nums sm:self-center sm:text-[38px]">
                          {lag === 0 ? (
                            <span className="text-[22px] sm:text-[26px]">
                              Same
                              <br />
                              night
                            </span>
                          ) : (
                            lag
                          )}
                          <small className="mt-1.5 block font-label text-[10px] tracking-[0.16em] text-bone-3 uppercase">
                            {lag === 0
                              ? "a tie, not a lead"
                              : lag === 1
                                ? "day to break wide"
                                : "days to break wide"}
                          </small>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
              <Ledger records={records} period={period} />
            </div>
          </>
        )}
      </div>
    </>
  );
}
