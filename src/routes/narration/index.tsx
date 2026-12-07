/**
 * The Cutting Room's narration bench (ADR-0007): every Story's AI narration,
 * and whether it is current. Uncut, like the rest of the Cutting Room.
 */
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Loading } from "@/components/common";
import { CuttingRoomHeader, NARRATION_STATUS as STATUS } from "@/components/noir/CuttingRoom";
import { currentUser } from "@/server/auth";
import { listNarrations } from "@/server/narration";

export const Route = createFileRoute("/narration/")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async () => ({ stories: await listNarrations() }),
  head: () => ({ meta: [{ title: "Narration · The Cutting Room — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Threading the narration reel…" />,
  component: NarrationList,
});

function NarrationList() {
  const { stories } = Route.useLoaderData();
  const fresh = stories.filter((s) => s.status === "fresh").length;
  return (
    <div className="mx-auto max-w-3xl px-[18px] sm:px-10">
      <CuttingRoomHeader
        current="narration"
        title="Narration"
        lede={`Chapter titles, loglines and the "Previously on…" recap are drafted by AI once per story, overnight, and checked against the spoiler shield. ${fresh} of ${stories.length} are current. Anything you change here wins, and stays changed when the AI redrafts.`}
      />
      <ul className="mt-8 list-none divide-y divide-line border-y border-line p-0">
        {stories.map((s) => {
          const st = STATUS[s.status];
          return (
            <li key={s.caseId}>
              <Link
                to="/narration/$caseId"
                params={{ caseId: s.caseId }}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 py-4 hover:bg-ink-2"
              >
                <span className="display text-[22px]">{s.title}</span>
                <span className={`tag ${st.tone}`}>{st.label}</span>
                <span className="text-xs text-bone-3">
                  {s.tellings} {s.tellings === 1 ? "telling" : "tellings"}
                  {s.followers > 0 && ` · ${s.followers} following`}
                  {s.edited && " · edited by hand"}
                  {s.rejected > 0 && ` · ${s.rejected} AI lines rejected`}
                  {" · "}
                  {st.note}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
