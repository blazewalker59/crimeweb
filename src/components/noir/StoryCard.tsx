/**
 * A Story on the shelf: a graded title card with a ghost year, its chapter
 * pips, and a line or two of meta underneath.
 */
import { Link } from "@tanstack/react-router";
import { Redacted } from "./Redacted";
import type { CSSProperties, ReactNode } from "react";
import type { StoryCard as Card, Pip } from "@/lib/shelf";
import { ghostYear, gradeFor } from "@/lib/grade";

const PIP_LABEL: Record<Pip, string> = { seen: "seen", told: "told", untold: "untold" };

export function Pips({ pips, label }: { pips: Array<Pip>; label?: string }) {
  const seen = pips.filter((p) => p === "seen").length;
  return (
    <span
      className="pips"
      role="img"
      aria-label={label ?? `${seen} of ${pips.length} chapters seen`}
    >
      {pips.map((p, i) => (
        <i key={i} data-pip={p} title={PIP_LABEL[p]} />
      ))}
    </span>
  );
}

interface TitleCardProps {
  id: string;
  title: string;
  year: string;
  kicker?: ReactNode;
  badge?: ReactNode;
  pips?: Array<Pip>;
  titleSize?: number;
  className?: string;
}

export function TitleCard({
  id,
  title,
  year,
  kicker,
  badge,
  pips,
  titleSize,
  className,
}: TitleCardProps) {
  const { a, b } = gradeFor(id);
  return (
    <div className={`art ${className ?? ""}`} style={{ "--a": a, "--b": b } as CSSProperties}>
      {year && (
        <span className="art-year" aria-hidden>
          {year}
        </span>
      )}
      {kicker && <span className="art-kicker">{kicker}</span>}
      {badge && <span className="art-badge">{badge}</span>}
      <span className="art-title" style={titleSize ? { fontSize: titleSize } : undefined}>
        {title}
      </span>
      {pips && pips.length > 0 && <Pips pips={pips} />}
    </div>
  );
}

interface StoryCardProps {
  card: Card;
  kicker?: ReactNode;
  badge?: ReactNode;
  /** The small caps line under the card. */
  src?: ReactNode;
  /** The first line of meta. */
  line?: ReactNode;
  /** The muted second line. */
  sub?: ReactNode;
  showPips?: boolean;
}

export function StoryCard({
  card,
  kicker,
  badge,
  src,
  line,
  sub,
  showPips = true,
}: StoryCardProps) {
  return (
    <Link to="/stories/$caseId" params={{ caseId: card.id }} className="card-link block">
      <TitleCard
        id={card.id}
        title={card.title}
        year={ghostYear(card.occurredYear, card.latestAt)}
        kicker={kicker}
        badge={badge ?? (card.brokeWide ? <span className="tag tag-wide">Broke wide</span> : null)}
        pips={showPips ? card.pips : undefined}
      />
      <div className="px-0.5 pt-3">
        {src && <div className="src">{src}</div>}
        {line && <div className="mt-1 text-[13.5px] text-bone">{line}</div>}
        {sub && <div className="mt-0.5 line-clamp-3 text-[12.5px] text-bone-3">{sub}</div>}
      </div>
    </Link>
  );
}

/** The logline under a discovery card, shielded. */
export function Logline({ card }: { card: Card }) {
  return card.logline.length > 0 ? <Redacted value={card.logline} /> : null;
}
