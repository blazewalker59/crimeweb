/**
 * The correction surface — a triage inbox (issue #15, #25). Presented as the
 * Cutting Room's first bench (ADR-0005).
 *
 * Promotes the accepted prototype design (variant A). The prototype lives at
 * /prototype/corrections and is deleted in #28.
 *
 * Ordered by confidence ascending, least certain first — the ordering
 * `coverage_status_idx (status, confidence)` exists to serve.
 */
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Link2, Undo2, X } from "lucide-react";
import { Loading } from "@/components/common";
import { CuttingRoomHeader } from "@/components/noir/CuttingRoom";
import { currentUser } from "@/server/auth";
import {
  confirmCoverage,
  listRecentlyReviewed,
  listReviewQueue,
  rejectCoverage,
  reverseReview,
} from "@/server/review";

export const Route = createFileRoute("/review")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async () => ({
    queue: await listReviewQueue(),
    reviewed: await listRecentlyReviewed(),
  }),
  head: () => ({ meta: [{ title: "The Cutting Room — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Lacing up the review reel…" />,
  component: Review,
});

function Review() {
  const { queue, reviewed } = Route.useLoaderData();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, fn: (opts: { data: string }) => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn({ data: id });
      await router.invalidate();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-[18px] sm:px-10">
      <CuttingRoomHeader
        current="review"
        title="Review"
        lede={
          queue.length === 0
            ? "Nothing on the bench. Every telling is filed under its story."
            : `${queue.length} telling${queue.length === 1 ? "" : "s"} filed under a story by extraction, below the confidence line. Least certain first. Confirm and it joins the watch order; reject and it’s cut.`
        }
      />

      <ul className="mt-8 list-none space-y-3 p-0">
        {queue.map((r) => (
          <li key={r.coverageId} className="border border-line-2 bg-ink-2 p-5">
            <div className="flex items-center gap-2">
              <Link2 className="h-3.5 w-3.5 text-bone-2" aria-hidden />
              <span className="label">Telling → story</span>
              <span className="label ml-auto tabular-nums">
                {r.confidence === null ? "—" : `${Math.round(r.confidence * 100)}% confident`}
              </span>
            </div>

            <p className="mt-3 mb-0">
              <span className="src">{r.sourceName}</span>{" "}
              <span className="font-serif text-lg">{r.mediaTitle}</span>
            </p>
            {r.mediaOverview && <p className="mt-1 mb-0 text-sm text-bone-2">{r.mediaOverview}</p>}

            <p className="mt-3 mb-0 text-sm">
              <span className="text-bone-3">filed under →</span>{" "}
              <span className="font-display text-base">{r.caseTitle}</span>
              {r.caseIsProvisional && <span className="tag tag-sodium ml-2">Provisional</span>}
            </p>

            <div className="mt-4 flex gap-2">
              <button
                disabled={busy === r.coverageId}
                onClick={() => void act(r.coverageId, confirmCoverage)}
                className="btn btn-sm btn-sodium"
              >
                <Check className="h-4 w-4" aria-hidden /> Confirm
              </button>
              <button
                disabled={busy === r.coverageId}
                onClick={() => void act(r.coverageId, rejectCoverage)}
                className="btn btn-sm"
              >
                <X className="h-4 w-4" aria-hidden /> Cut it
              </button>
            </div>
          </li>
        ))}
      </ul>

      {reviewed.length > 0 && (
        <section className="mt-10">
          <h2 className="display border-b border-line pb-3 text-[26px]">Recently reviewed</h2>
          <p className="mt-2 text-xs text-bone-3">
            Anyone on the invite list can undo any of these. There is no approval queue — the audit
            trail and reversal are the whole correction mechanism.
          </p>
          <ul className="mt-3 list-none space-y-2 p-0">
            {reviewed.map((r) => (
              <li
                key={r.auditId}
                className="flex items-start gap-3 border-b border-line py-3 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="m-0">
                    <span className="label !text-bone-2">{r.action}</span>{" "}
                    <span className="text-bone">{r.mediaTitle}</span>{" "}
                    <span className="text-bone-3">→</span>{" "}
                    <span className="text-bone-2">{r.caseTitle}</span>
                  </p>
                  <p className="m-0 text-xs text-bone-3">{new Date(r.at).toLocaleString()}</p>
                </div>
                {r.action !== "reverse" && (
                  <button
                    disabled={busy === r.auditId}
                    onClick={() => void act(r.auditId, reverseReview)}
                    className="btn btn-sm shrink-0"
                  >
                    <Undo2 className="h-3 w-3" aria-hidden /> Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
