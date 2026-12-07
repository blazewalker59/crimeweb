/**
 * The Cutting Room's shared header: Review and Merge are two benches in one
 * room. Editing the case graph is editing the story, and anyone on the invite
 * list can undo anything here (ADR-0002).
 */
import { Link } from "@tanstack/react-router";

export function CuttingRoomHeader({
  current,
  title,
  lede,
}: {
  current: "review" | "merge";
  title: string;
  lede: string;
}) {
  return (
    <header className="pt-12">
      <div className="label label-sodium">The Cutting Room</div>
      <h1 className="display mt-3 text-[44px] sm:text-[64px]">{title}</h1>
      <p className="narrator mt-3 max-w-2xl text-lg">{lede}</p>
      <nav aria-label="Cutting Room" className="mt-6 flex gap-6 border-b border-line">
        {(
          [
            ["review", "/review", "Review links"],
            ["merge", "/merge", "Merge stories"],
          ] as const
        ).map(([key, to, label]) => (
          <Link
            key={key}
            to={to}
            aria-current={current === key ? "page" : undefined}
            className={`label -mb-px border-b-2 py-3 !text-[12px] ${
              current === key ? "border-sodium !text-bone" : "border-transparent hover:!text-bone"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
