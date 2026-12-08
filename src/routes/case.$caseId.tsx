/**
 * A case: every telling of it across every program, newest first, each
 * marked as the first coverage, a program new to the case, or a revisit.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { Repeat } from "lucide-react";
import type { CaseEntry } from "@/lib/coverage";
import { Loading } from "@/components/common";
import { formatDate } from "@/lib/dates";
import { currentUser } from "@/server/auth";
import { getCase } from "@/server/coverage";

export const Route = createFileRoute("/case/$caseId")({
  beforeLoad: async () => {
    if (!(await currentUser())) throw redirect({ to: "/signin" });
  },
  loader: async ({ params }) => {
    const { page, redirectTo } = await getCase({ data: params.caseId });
    // A merged-away case lives on as its survivor, so old links keep working.
    if (redirectTo) throw redirect({ to: "/case/$caseId", params: { caseId: redirectTo } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.title} — CrimeWeb` : "Case — CrimeWeb" }],
  }),
  pendingComponent: () => <Loading />,
  component: CasePage,
});

const ordinal = (n: number) =>
  `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;

function Note({ e }: { e: CaseEntry }) {
  if (e.proposed)
    return (
      <span className="tag bg-zinc-100 text-zinc-600" title="Awaiting review in Fix">
        Unconfirmed match
      </span>
    );
  if (e.note === "first") return <span className="tag bg-first-bg text-first">First coverage</span>;
  if (e.note === "revisit")
    return (
      <span className="tag bg-same-bg text-same">
        <Repeat className="mr-1 h-3 w-3" aria-hidden />
        Same program, {ordinal(e.ordinal ?? 2)} time
      </span>
    );
  if (e.note === "new-program")
    return <span className="tag bg-before-bg text-before">New program, covered before</span>;
  return null;
}

function Entry({ e, synopses }: { e: CaseEntry; synopses: Record<string, string | null> }) {
  const series = e.tellings.length > 1;
  const head = e.tellings[0];
  const range =
    series && e.lastReleasedAt && e.lastReleasedAt !== e.releasedAt
      ? `${formatDate(e.releasedAt)} – ${formatDate(e.lastReleasedAt)}`
      : formatDate(e.releasedAt);
  return (
    <li className={`py-4 ${e.proposed ? "opacity-75" : ""}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
        <span className="font-semibold tracking-wide text-zinc-900 uppercase">
          {e.film ? "Film" : e.program}
        </span>
        <span className="text-zinc-500 tabular-nums">{range}</span>
        <Note e={e} />
      </div>
      {series ? (
        <>
          <h3 className="m-0 mt-0.5 text-[16px] font-semibold">
            {e.program} · {e.tellings.length} episodes
          </h3>
          <ol className="mt-1 mb-0 pl-5 text-sm text-zinc-700">
            {e.tellings.map((t) => (
              <li key={t.mediaId}>{t.title}</li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <h3 className="m-0 mt-0.5 text-[16px] font-semibold">{head.title}</h3>
          {synopses[head.mediaId] && (
            <p className="mt-1 mb-0 text-sm text-zinc-600">{synopses[head.mediaId]}</p>
          )}
        </>
      )}
    </li>
  );
}

function CasePage() {
  const c = Route.useLoaderData();
  const o = c.overview;
  const confirmed = o.entries.filter((e) => !e.proposed).length;

  return (
    <div className="mx-auto max-w-3xl px-4 pt-5">
      <h1 className="m-0 text-2xl leading-tight font-bold tracking-tight">{c.title}</h1>
      {(c.location || c.occurredYear) && (
        <p className="mt-1 mb-0 text-zinc-600">
          {[c.location, c.occurredYear].filter(Boolean).join(" · ")}
        </p>
      )}
      {c.summary && <p className="mt-2 mb-0 text-sm text-zinc-700">{c.summary}</p>}

      <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm">
        {confirmed === 0 ? (
          <span className="text-zinc-600">No confirmed coverage yet.</span>
        ) : (
          <>
            <span className="font-medium">
              Covered {confirmed === 1 ? "once" : `${confirmed} times`}
              {o.programs.length > 1 && ` by ${o.programs.length} programs`}
            </span>
            {o.firstDate && (
              <span className="text-zinc-600">
                {" "}
                ·{" "}
                {o.firstDate === o.lastDate
                  ? formatDate(o.firstDate)
                  : `${o.firstDate.slice(0, 4)}–${o.lastDate?.slice(0, 4)}`}
              </span>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {o.programs.map((p) => (
                <span key={p.key} className="chip border-zinc-200 bg-white text-zinc-700">
                  {p.name}
                  {p.count > 1 && <span className="text-same">×{p.count}</span>}
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      <ul className="m-0 mt-3 list-none divide-y divide-zinc-100 p-0">
        {o.entries.map((e) => (
          <Entry key={e.tellings[0].mediaId} e={e} synopses={c.synopses} />
        ))}
      </ul>
    </div>
  );
}
