/**
 * Merge and the Provisional Case queue (issue #26) — the Cutting Room's
 * second bench (ADR-0005). In the UI a Case is a Story.
 *
 * Side-by-side, because judging a merge needs both cases visible at once —
 * which no discovery surface provides. That was variant B of the
 * correction-surface prototype: it lost as the primary surface, but it is the
 * right shape for this particular decision.
 */
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeftRight, Check, GitMerge, Undo2 } from "lucide-react";
import type { MergeCandidate } from "@/server/merge";
import { Loading } from "@/components/common";
import { CuttingRoomHeader } from "@/components/noir/CuttingRoom";
import { currentUser } from "@/server/auth";
import {
  confirmProvisional,
  listMergeCandidates,
  listProvisionalCases,
  listRecentMerges,
  mergeCases,
  reverseMerge,
} from "@/server/merge";

export const Route = createFileRoute("/merge")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async () => ({
    pairs: await listMergeCandidates(),
    provisional: await listProvisionalCases(),
    recent: await listRecentMerges(),
  }),
  head: () => ({ meta: [{ title: "Merge · The Cutting Room — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Splicing…" />,
  component: Merge,
});

/**
 * Everything needed to judge a Case.
 *
 * A title and a coverage count are not enough — "Woman shot outside her
 * workplace, 1 coverage link" tells you nothing about whether it is real or
 * whether it duplicates another Case. The episode text is the evidence, so it
 * is shown in full.
 */
function CaseCard({ c }: { c: MergeCandidate }) {
  return (
    <div className="bg-ink-2 p-5">
      <h3 className="display text-[22px]">
        <Link to="/stories/$caseId" params={{ caseId: c.caseId }} className="hover:text-sodium-2">
          {c.displayTitle}
        </Link>
      </h3>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-bone-3">
        {c.location && <span>{c.location}</span>}
        {c.occurredYear && <span className="tabular-nums">{c.occurredYear}</span>}
        {c.isProvisional && <span className="tag tag-sodium">Provisional</span>}
      </div>

      {c.summary && <p className="mt-2 text-sm text-bone-2">{c.summary}</p>}

      {c.people.length > 0 && (
        <ul className="mt-3 flex list-none flex-wrap gap-1.5 p-0">
          {c.people.map((p) => (
            <li key={`${p.role}_${p.name}`} className="tag tag-open !normal-case !tracking-normal">
              {p.name}
              <span className="ml-1 text-bone-3">{p.role}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 space-y-2 border-t border-line pt-3">
        <p className="label m-0">
          {c.coverageCount} telling{c.coverageCount === 1 ? "" : "s"}
        </p>
        {c.coverage.map((cv, i) => (
          <div key={i} className="text-sm">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="src">{cv.sourceName}</span>
              <span className="text-xs text-bone-3 tabular-nums">{cv.releasedAt ?? "undated"}</span>
              {cv.confidence !== null && (
                <span className="text-xs text-bone-3">{Math.round(cv.confidence * 100)}%</span>
              )}
              {cv.status === "proposed" && <span className="tag tag-open">Unconfirmed</span>}
            </div>
            <p className="m-0 font-serif text-bone">{cv.mediaTitle}</p>
            {cv.mediaOverview && (
              <p className="mt-0.5 mb-0 text-xs leading-relaxed text-bone-2">{cv.mediaOverview}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Merge() {
  const { pairs, provisional, recent } = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const doMerge = async (loserId: string, survivorId: string) => {
    setBusy(loserId);
    try {
      await mergeCases({ data: { loserId, survivorId } });
      await router.invalidate();
    } finally {
      setBusy(null);
    }
  };

  const doUndo = async (auditId: string) => {
    setBusy(auditId);
    try {
      await reverseMerge({ data: auditId });
      await router.invalidate();
    } finally {
      setBusy(null);
    }
  };

  const doConfirm = async (caseId: string) => {
    setBusy(caseId);
    try {
      await confirmProvisional({ data: caseId });
      await router.invalidate();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-[18px] sm:px-10">
      <CuttingRoomHeader
        current="merge"
        title="Merge"
        lede="Stories that share a named person. Extraction files each telling on its own, so one case told two ways lands twice — only a human can see they are one story."
      />

      {pairs.length === 0 ? (
        <p className="narrator mt-8 text-lg">No stories to splice.</p>
      ) : (
        <ul className="mt-8 list-none space-y-8 p-0">
          {pairs.map((p) => (
            <li key={`${p.left.caseId}_${p.right.caseId}`}>
              <p className="label label-crimson mb-2 flex items-center gap-2">
                <GitMerge className="h-3.5 w-3.5" aria-hidden />
                both name {p.sharedName}
              </p>
              <div className="grid grid-cols-1 gap-px overflow-hidden border border-line-2 bg-line-2 md:grid-cols-2">
                <CaseCard c={p.left} />
                <CaseCard c={p.right} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  disabled={busy === p.right.caseId}
                  onClick={() => void doMerge(p.right.caseId, p.left.caseId)}
                  className="btn btn-sm btn-sodium"
                >
                  <ArrowLeftRight className="h-4 w-4" aria-hidden /> Keep left, splice right in
                </button>
                <button
                  disabled={busy === p.left.caseId}
                  onClick={() => void doMerge(p.left.caseId, p.right.caseId)}
                  className="btn btn-sm"
                >
                  <ArrowLeftRight className="h-4 w-4" aria-hidden /> Keep right, splice left in
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {recent.length > 0 && (
        <section className="mt-12">
          <h2 className="display border-b border-line pb-3 text-[26px]">Recently merged</h2>
          <p className="mt-2 text-xs text-bone-3">
            Nothing is deleted by a merge, so any of these can be undone: the tellings return to the
            merged-away story and it surfaces again.
          </p>
          <ul className="mt-3 list-none space-y-2 p-0">
            {recent.map((m) => (
              <li
                key={m.auditId}
                className="flex items-start gap-3 border-b border-line py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="m-0">
                    <span className="text-bone-2">{m.loserTitle}</span>{" "}
                    <span className="text-bone-3">→</span> {m.survivorTitle}
                  </p>
                  <p className="m-0 text-xs text-bone-3">
                    {new Date(m.at).toLocaleString()} · {m.movedCount} telling
                    {m.movedCount === 1 ? "" : "s"} moved
                  </p>
                </div>
                <button
                  disabled={busy === m.auditId}
                  onClick={() => void doUndo(m.auditId)}
                  className="btn btn-sm shrink-0"
                >
                  <Undo2 className="h-3 w-3" aria-hidden /> Undo
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-12">
        <h2 className="display border-b border-line pb-3 text-[26px]">
          Provisional stories ({provisional.length})
        </h2>
        <p className="mt-2 text-xs text-bone-3">
          Opened from a telling that couldn’t be matched to a known story. The routine output of
          ingest, not an error — confirming one clears the flag.
        </p>
        <ul className="mt-3 list-none space-y-4 p-0">
          {provisional.slice(0, 25).map((c) => (
            <li key={c.caseId} className="overflow-hidden border border-line-2">
              <CaseCard c={c} />
              <div className="flex justify-end bg-ink-2 px-5 pb-5">
                <button
                  disabled={busy === c.caseId}
                  onClick={() => void doConfirm(c.caseId)}
                  className="btn btn-sm btn-sodium"
                >
                  <Check className="h-4 w-4" aria-hidden /> Confirm as a real story
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
