/**
 * Fix — keeping "covered before" right. Three jobs:
 *   - uncertain links: confirm or reject what extraction wasn't sure of
 *     (least certain first);
 *   - duplicates: one case minted twice, merged side by side;
 *   - undo: any review or merge, reversed (ADR-0002: the audit trail and
 *     reversal are the whole correction mechanism).
 */
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { MergeCandidate } from "@/server/merge";
import { Loading } from "@/components/common";
import { formatDate } from "@/lib/dates";
import { currentUser } from "@/server/auth";
import { listMergeCandidates, listRecentMerges, mergeCases, reverseMerge } from "@/server/merge";
import {
  confirmCoverage,
  listRecentlyReviewed,
  listReviewQueue,
  rejectCoverage,
  reverseReview,
} from "@/server/review";

export const Route = createFileRoute("/fix")({
  beforeLoad: async () => {
    if (!(await currentUser())) throw redirect({ to: "/signin" });
  },
  loader: async () => {
    const [queue, reviewed, pairs, merges] = await Promise.all([
      listReviewQueue(),
      listRecentlyReviewed(),
      listMergeCandidates(),
      listRecentMerges(),
    ]);
    return { queue, reviewed, pairs, merges };
  },
  head: () => ({ meta: [{ title: "Fix — CrimeWeb" }] }),
  pendingComponent: () => <Loading />,
  component: Fix,
});

const ACTION: Record<string, string> = {
  confirm: "Confirmed",
  reject: "Rejected",
  reverse: "Undid a review of",
};

const H2 = "m-0 mt-8 border-b border-zinc-200 pb-1.5 text-base font-semibold";

/** Everything needed to judge whether two cases are one: the episodes. */
function CaseCard({ c }: { c: MergeCandidate }) {
  return (
    <div className="min-w-0 bg-white p-3">
      <Link
        to="/case/$caseId"
        params={{ caseId: c.caseId }}
        className="font-semibold hover:underline"
      >
        {c.displayTitle}
      </Link>
      <p className="m-0 text-xs text-zinc-500">
        {[c.location, c.occurredYear].filter(Boolean).join(" · ") || "No place or year"}
        {c.people.length > 0 && ` · ${c.people.map((p) => `${p.name} (${p.role})`).join(", ")}`}
      </p>
      <ul className="m-0 mt-2 list-none space-y-1.5 p-0">
        {c.coverage.map((cv, i) => (
          <li key={i} className="text-sm">
            <span className="text-xs font-semibold uppercase">{cv.sourceName}</span>{" "}
            <span className="text-xs text-zinc-500">{formatDate(cv.releasedAt)}</span>
            {cv.status === "proposed" && (
              <span className="tag ml-1 bg-zinc-100 text-zinc-600">unconfirmed</span>
            )}
            <br />
            {cv.mediaTitle}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Fix() {
  const { queue, reviewed, pairs, merges } = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (key: string, run: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await run();
      await router.invalidate();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pt-5">
      <h1 className="m-0 text-2xl font-bold tracking-tight">Fix</h1>
      <p className="mt-1 mb-0 text-sm text-zinc-600">
        Keep “covered before” right. Everything here can be undone.
      </p>
      <p className="mt-2 mb-0 flex gap-3 text-sm">
        <a href="#links" className="text-blue-700 hover:underline">
          Uncertain links ({queue.length})
        </a>
        <a href="#duplicates" className="text-blue-700 hover:underline">
          Duplicates ({pairs.length})
        </a>
        <a href="#undo" className="text-blue-700 hover:underline">
          Undo
        </a>
      </p>

      <h2 id="links" className={H2}>
        Uncertain links
      </h2>
      {queue.length === 0 ? (
        <p className="text-sm text-zinc-600">Nothing to review.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-zinc-100 p-0">
          {queue.map((r) => (
            <li key={r.coverageId} className="py-3">
              <div className="text-xs">
                <span className="font-semibold uppercase">{r.sourceName}</span>{" "}
                <span className="text-zinc-500">
                  {r.confidence === null ? "" : `${Math.round(r.confidence * 100)}% sure`}
                </span>
              </div>
              <p className="m-0 font-semibold">{r.mediaTitle}</p>
              {r.mediaOverview && <p className="m-0 text-sm text-zinc-600">{r.mediaOverview}</p>}
              <p className="m-0 mt-1 text-sm">
                <span className="text-zinc-500">is about →</span>{" "}
                <Link
                  to="/case/$caseId"
                  params={{ caseId: r.caseId }}
                  className="font-medium underline decoration-zinc-300 underline-offset-2"
                >
                  {r.caseTitle}
                </Link>
                ?
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  className="btn btn-primary"
                  disabled={busy === r.coverageId}
                  onClick={() =>
                    void act(r.coverageId, () => confirmCoverage({ data: r.coverageId }))
                  }
                >
                  Yes, confirm
                </button>
                <button
                  className="btn"
                  disabled={busy === r.coverageId}
                  onClick={() =>
                    void act(r.coverageId, () => rejectCoverage({ data: r.coverageId }))
                  }
                >
                  No, reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 id="duplicates" className={H2}>
        Possible duplicates
      </h2>
      <p className="mt-1 text-xs text-zinc-500">
        Cases that name the same person. If they're one case, merge them; nothing is deleted.
      </p>
      {pairs.length === 0 ? (
        <p className="text-sm text-zinc-600">No likely duplicates.</p>
      ) : (
        <ul className="m-0 list-none space-y-5 p-0">
          {pairs.map((p) => (
            <li key={`${p.left.caseId}_${p.right.caseId}`}>
              <p className="m-0 mb-1 text-xs text-zinc-500">Both name {p.sharedName}</p>
              <div className="grid grid-cols-1 gap-px overflow-hidden rounded-md border border-zinc-200 bg-zinc-200 sm:grid-cols-2">
                <CaseCard c={p.left} />
                <CaseCard c={p.right} />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className="btn"
                  disabled={busy !== null}
                  onClick={() =>
                    void act(p.right.caseId, () =>
                      mergeCases({ data: { loserId: p.right.caseId, survivorId: p.left.caseId } }),
                    )
                  }
                >
                  Merge into left
                </button>
                <button
                  className="btn"
                  disabled={busy !== null}
                  onClick={() =>
                    void act(p.left.caseId, () =>
                      mergeCases({ data: { loserId: p.left.caseId, survivorId: p.right.caseId } }),
                    )
                  }
                >
                  Merge into right
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 id="undo" className={H2}>
        Undo
      </h2>
      {merges.length === 0 && reviewed.length === 0 ? (
        <p className="text-sm text-zinc-600">No recent changes.</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-zinc-100 p-0 text-sm">
          {merges.map((m) => (
            <li key={m.auditId} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                Merged <span className="text-zinc-600">{m.loserTitle}</span> →{" "}
                <span className="font-medium">{m.survivorTitle}</span>
                <div className="text-xs text-zinc-500">
                  {new Date(m.at).toLocaleString()} · {m.movedCount} link
                  {m.movedCount === 1 ? "" : "s"} moved
                </div>
              </div>
              <button
                className="btn shrink-0"
                disabled={busy === m.auditId}
                onClick={() => void act(m.auditId, () => reverseMerge({ data: m.auditId }))}
              >
                Undo
              </button>
            </li>
          ))}
          {reviewed.map((r) => (
            <li key={r.auditId} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{ACTION[r.action] ?? r.action}</span> {r.mediaTitle}{" "}
                <span className="text-zinc-500">→</span> {r.caseTitle}
                <div className="text-xs text-zinc-500">{new Date(r.at).toLocaleString()}</div>
              </div>
              {r.action !== "reverse" && (
                <button
                  className="btn shrink-0"
                  disabled={busy === r.auditId}
                  onClick={() => void act(r.auditId, () => reverseReview({ data: r.auditId }))}
                >
                  Undo
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
