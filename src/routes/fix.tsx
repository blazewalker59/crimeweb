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
import { Exhibit } from "@/components/broadcast";
import { Program } from "@/components/Program";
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

function SectionHead({ id, title, count }: { id: string; title: string; count?: number }) {
  return (
    <div className="section-head">
      <h2 id={id} className="section-title scroll-mt-20">
        {title}
      </h2>
      {count !== undefined && <span className="count">{count}</span>}
    </div>
  );
}

/** Everything needed to judge whether two cases are one: the episodes. */
function CaseCard({ c, side }: { c: MergeCandidate; side: "Left" | "Right" }) {
  return (
    <Exhibit
      quiet
      label="Exhibit"
      mark={side === "Left" ? "L" : "R"}
      titleAs="p"
      title={
        <Link to="/case/$caseId" params={{ caseId: c.caseId }} className="link">
          {c.displayTitle}
        </Link>
      }
    >
      <p className="m-0 mt-1.5 text-xs text-ink-3">
        {[c.location, c.occurredYear].filter(Boolean).join(" · ") || "No place or year"}
        {c.people.length > 0 && ` · ${c.people.map((p) => `${p.name} (${p.role})`).join(", ")}`}
      </p>
      <ul className="m-0 mt-3 list-none space-y-2.5 p-0">
        {c.coverage.map((cv, i) => (
          <li key={i} className="text-sm">
            <span className="record-meta">
              <Program name={cv.sourceName} />
              <span className="when">{formatDate(cv.releasedAt)}</span>
              {cv.status === "proposed" && <span className="tag tag-muted">Unconfirmed</span>}
            </span>
            <span className="mt-0.5 block">{cv.mediaTitle}</span>
          </li>
        ))}
      </ul>
    </Exhibit>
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
    <div className="wrap">
      <div className="column">
        <header className="page-head">
          <p className="kicker">The desk</p>
          <h1 className="page-title">Fix</h1>
          <p className="lede">Keep “covered before” right. Everything here can be undone.</p>
        </header>
        <nav aria-label="On this page" className="mt-5 flex flex-wrap gap-2">
          <a href="#links" className="filter">
            Uncertain links · {queue.length}
          </a>
          <a href="#duplicates" className="filter">
            Duplicates · {pairs.length}
          </a>
          <a href="#undo" className="filter">
            Undo
          </a>
        </nav>

        <SectionHead id="links" title="Uncertain links" count={queue.length} />
        {queue.length === 0 ? (
          <p className="fine">Nothing to review.</p>
        ) : (
          <ul className="entries">
            {queue.map((r) => (
              <li key={r.coverageId} className="entry">
                <div className="entry-meta">
                  <Program name={r.sourceName} />
                  {r.confidence !== null && (
                    <span className="when">{Math.round(r.confidence * 100)}% sure</span>
                  )}
                </div>
                <h3 className="entry-title">{r.mediaTitle}</h3>
                {r.mediaOverview && (
                  <p className="mt-1 mb-0 max-w-[44em] text-sm text-ink-2">{r.mediaOverview}</p>
                )}
                <p className="entry-case mt-2">
                  <span className="where">is about →</span>{" "}
                  <Link to="/case/$caseId" params={{ caseId: r.caseId }} className="font-medium">
                    {r.caseTitle}
                  </Link>
                  ?
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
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

        <SectionHead id="duplicates" title="Possible duplicates" count={pairs.length} />
        <p className="fine mt-2">
          Cases that name the same person. If they're one case, merge them; nothing is deleted.
        </p>
        {pairs.length === 0 ? (
          <p className="fine">No likely duplicates.</p>
        ) : (
          <ul className="m-0 mt-5 list-none space-y-8 p-0">
            {pairs.map((p) => (
              <li key={`${p.left.caseId}_${p.right.caseId}`}>
                <p className="label mt-0 mb-2.5">Both name {p.sharedName}</p>
                <div className="pair">
                  <CaseCard c={p.left} side="Left" />
                  <CaseCard c={p.right} side="Right" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className="btn"
                    disabled={busy !== null}
                    onClick={() =>
                      void act(p.right.caseId, () =>
                        mergeCases({
                          data: { loserId: p.right.caseId, survivorId: p.left.caseId },
                        }),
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
                        mergeCases({
                          data: { loserId: p.left.caseId, survivorId: p.right.caseId },
                        }),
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

        <SectionHead id="undo" title="Undo" />
        {merges.length === 0 && reviewed.length === 0 ? (
          <p className="fine">No recent changes.</p>
        ) : (
          <ul className="entries text-sm">
            {merges.map((m) => (
              <li key={m.auditId} className="entry flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  Merged <span className="text-ink-2">{m.loserTitle}</span> →{" "}
                  <span className="font-medium">{m.survivorTitle}</span>
                  <div className="mt-0.5 font-mono text-xs text-ink-3">
                    {new Date(m.at).toLocaleString()} · {m.movedCount} link
                    {m.movedCount === 1 ? "" : "s"} moved
                  </div>
                </div>
                <button
                  className="btn btn-sm shrink-0"
                  disabled={busy === m.auditId}
                  onClick={() => void act(m.auditId, () => reverseMerge({ data: m.auditId }))}
                >
                  Undo
                </button>
              </li>
            ))}
            {reviewed.map((r) => (
              <li key={r.auditId} className="entry flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{ACTION[r.action] ?? r.action}</span> {r.mediaTitle}{" "}
                  <span className="text-ink-3">→</span> {r.caseTitle}
                  <div className="mt-0.5 font-mono text-xs text-ink-3">
                    {new Date(r.at).toLocaleString()}
                  </div>
                </div>
                {r.action !== "reverse" && (
                  <button
                    className="btn btn-sm shrink-0"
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
    </div>
  );
}
