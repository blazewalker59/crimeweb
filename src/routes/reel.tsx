/**
 * The Reel — every telling as it aired, newest first (issues #14, #24).
 *
 * Formerly the home timeline. Home is now the Now Following shelf; the Reel
 * keeps the raw chronological feed, where you see the programmes converging
 * in real time. Titles pass through the reader's spoiler shield.
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { TimelineSibling } from "@/server/timeline";
import { Loading } from "@/components/common";
import { Redacted } from "@/components/noir/Redacted";
import { TitleCard } from "@/components/noir/StoryCard";
import { stillUrl } from "@/lib/tmdb";
import { fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { listSources } from "@/server/sources";
import { listTimeline } from "@/server/timeline";

export const Route = createFileRoute("/reel")({
  // `source` is optional: omitted from the returned object rather than set to
  // undefined, so links to /reel do not have to pass it.
  validateSearch: (s: Record<string, unknown>): { source?: string } =>
    typeof s.source === "string" && s.source.length > 0 ? { source: s.source } : {},
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loaderDeps: ({ search }) => ({ source: search.source }),
  loader: async ({ deps }) => ({
    events: await listTimeline({ data: deps.source }),
    sources: await listSources(),
  }),
  head: () => ({ meta: [{ title: "The Reel — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Threading the reel…" />,
  component: Reel,
});

/**
 * A still, or a title card. Only ~68% of items carry a TMDb still and The
 * First 48 has none, so the frame is always reserved and always filled.
 */
function Frame({
  id,
  stillPath,
  sourceName,
}: {
  id: string;
  stillPath: string | null;
  sourceName: string;
}) {
  const url = stillUrl(stillPath, "w185");
  if (!url) {
    return (
      <div className="w-28 shrink-0 sm:w-36" aria-hidden>
        <TitleCard id={id} title={sourceName} year="" titleSize={14} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      className="aspect-video w-28 shrink-0 rounded-[3px] object-cover ring-1 ring-white/5 sm:w-36"
    />
  );
}

/** "Also told by Dateline" / "Also told by Dateline +1". */
function disclosureLabel(siblings: Array<TimelineSibling>) {
  const names = [...new Set(siblings.map((s) => s.sourceName))];
  return names.length === 1
    ? `Also told by ${names[0]}`
    : `Also told by ${names[0]} +${names.length - 1}`;
}

function Reel() {
  const { events, sources } = Route.useLoaderData();
  const { source } = Route.useSearch();
  const [open, setOpen] = useState<Set<string>>(new Set());

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="mx-auto max-w-4xl px-[18px] pt-12 sm:px-10">
      <div className="label label-sodium">Every telling, as it aired</div>
      <h1 className="display mt-3 text-[48px] sm:text-[80px]">The Reel</h1>
      <p className="narrator mt-3 max-w-2xl text-lg">
        Newest first, uncut and in air order. When a second programme picks a story up, it shows
        here first.
      </p>

      <nav className="mt-8 flex flex-wrap gap-2" aria-label="Filter by programme">
        <Link
          to="/reel"
          search={{}}
          aria-current={source === undefined ? "page" : undefined}
          className={`pill ${source === undefined ? "pill-sodium" : "hover:text-bone"}`}
        >
          All programmes
        </Link>
        {sources.map((s) => (
          <Link
            key={s.id}
            to="/reel"
            search={{ source: s.id }}
            aria-current={source === s.id ? "page" : undefined}
            className={`pill ${source === s.id ? "pill-sodium" : "hover:text-bone"}`}
          >
            {s.name}
            <span className="tabular-nums opacity-60">{s.mediaCount}</span>
          </Link>
        ))}
      </nav>

      {events.length === 0 ? (
        <p className="narrator mt-12 text-lg">
          Nothing on the reel yet. Ingest runs daily and threads it as programmes air.
        </p>
      ) : (
        <ol className="relative mt-8 ml-1 list-none border-l border-dashed border-line-2 p-0">
          {events.map((e) => {
            const isOpen = open.has(e.id);
            const wide = e.siblings.length > 0;
            return (
              <li key={e.id} className="relative pb-7 pl-5 sm:pl-7">
                <span
                  aria-hidden
                  className={`absolute top-2 -left-[5px] h-2.5 w-2.5 rounded-full ring-4 ring-ink ${
                    wide ? "bg-crimson-2" : "bg-bone-3"
                  }`}
                />
                <div className="label tabular-nums">
                  {e.releasedAt ? fmtDay(e.releasedAt) : "Undated"}
                </div>
                <div className="mt-2 flex gap-4">
                  <Frame id={e.caseId} stillPath={e.stillPath} sourceName={e.sourceName} />
                  <div className="min-w-0 flex-1">
                    <div className="src">{e.sourceName}</div>
                    <p className="m-0 mt-0.5 font-serif text-lg leading-snug">
                      <Redacted value={e.title} />
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Link
                        to="/stories/$caseId"
                        params={{ caseId: e.caseId }}
                        className="text-sm text-bone-2 underline decoration-line-2 underline-offset-2 hover:text-bone"
                      >
                        {e.caseTitle}
                      </Link>
                      {e.isProvisional && <span className="tag tag-sodium">Provisional</span>}
                      {e.proposed && <span className="tag tag-open">Unconfirmed</span>}
                    </div>

                    {wide && (
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() => toggle(e.id)}
                          aria-expanded={isOpen}
                          aria-controls={`elsewhere-${e.id}`}
                          className="tag tag-wide inline-flex cursor-pointer items-center gap-1.5 !py-1.5"
                        >
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
                            aria-hidden
                          />
                          {disclosureLabel(e.siblings)}
                        </button>

                        {isOpen && (
                          <ul
                            id={`elsewhere-${e.id}`}
                            className="mt-2 list-none space-y-2 border-l-2 border-crimson/40 p-0 pl-3"
                          >
                            {e.siblings.map((s) => (
                              <li key={s.id} className="text-sm">
                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="src">{s.sourceName}</span>
                                  <span className="text-xs text-bone-3 tabular-nums">
                                    {s.releasedAt ? fmtDay(s.releasedAt) : "undated"}
                                    {s.gapDays !== null &&
                                      ` · ${s.gapDays === 0 ? "same night" : `${s.gapDays} days apart`}`}
                                  </span>
                                </div>
                                <p className="m-0 text-bone-2">
                                  <Redacted value={s.title} />
                                </p>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
