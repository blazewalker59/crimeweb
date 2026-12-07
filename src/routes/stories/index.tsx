/**
 * Every Story with at least one telling: the ones you follow first, then the
 * rest ranked by Heat — recency multiplied by how many programmes converged.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { StoryCard as Card } from "@/lib/shelf";
import { EmptyState, Loading } from "@/components/common";
import { Logline, StoryCard } from "@/components/noir/StoryCard";
import { toCard } from "@/lib/shelf";
import { fmtDay } from "@/lib/story";
import { currentUser } from "@/server/auth";
import { listStories } from "@/server/stories";

export const Route = createFileRoute("/stories/")({
  beforeLoad: async () => {
    const user = await currentUser();
    if (!user) throw redirect({ to: "/signin" });
  },
  loader: async () => ({ cards: (await listStories()).map(toCard) }),
  head: () => ({ meta: [{ title: "Stories — CrimeWeb" }] }),
  pendingComponent: () => <Loading message="Pulling the files…" />,
  component: StoriesIndex,
});

function Grid({ cards }: { cards: Array<Card> }) {
  return (
    <ul className="grid list-none grid-cols-1 gap-x-5 gap-y-8 p-0 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((c) => (
        <li key={c.id}>
          <StoryCard
            card={c}
            kicker={
              <span className="label !text-[10px]">
                {c.tellings} {c.tellings === 1 ? "telling" : "tellings"}
              </span>
            }
            src={`${c.sources.join(" · ")}${c.latestAt ? ` · ${fmtDay(c.latestAt)}` : ""}`}
            sub={<Logline card={c} />}
          />
        </li>
      ))}
    </ul>
  );
}

function StoriesIndex() {
  const { cards } = Route.useLoaderData();
  const following = cards.filter((c) => c.following);
  const rest = cards.filter((c) => !c.following);

  return (
    <div className="mx-auto max-w-[1320px] px-[18px] pt-12 sm:px-10">
      <div className="label label-sodium">{cards.length} stories</div>
      <h1 className="display mt-3 text-[44px] sm:text-[72px]">Every case is a story.</h1>
      <p className="narrator mt-3 max-w-2xl text-lg">
        Some have been told once. Some have been told by everyone. Pick one up anywhere — the watch
        order puts it back in sequence.
      </p>

      {cards.length === 0 && (
        <EmptyState
          title="No stories yet"
          description="Ingest runs daily; stories appear here as programmes tell them."
        />
      )}

      {following.length > 0 && (
        <section className="mt-14" aria-labelledby="following-title">
          <h2 id="following-title" className="display mb-5 border-b border-line pb-3 text-[28px]">
            You follow
          </h2>
          <Grid cards={following} />
        </section>
      )}
      {rest.length > 0 && (
        <section className="mt-14" aria-labelledby="all-title">
          <h2 id="all-title" className="display mb-5 border-b border-line pb-3 text-[28px]">
            {following.length > 0 ? "Everything else" : "All stories"}
            <em className="narrator ml-3.5 align-middle text-[17px] text-bone-3">hottest first</em>
          </h2>
          <Grid cards={rest} />
        </section>
      )}
    </div>
  );
}
