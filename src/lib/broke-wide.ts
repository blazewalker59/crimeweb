/**
 * Broke Wide's "pick your telling" (ADR-0005).
 *
 * When a story breaks wide, two programmes usually cover the same stretch of
 * it. Rather than ask the reader to watch both, the watch order keeps one on
 * the path and marks the other an alternate angle. This explains that choice
 * in a sentence, from the same rules the Story's watch order uses.
 */
import { chapterSpan, classifyTelling, covers, numeral, watchOrder } from "./chapters";
import { daysBetween, humanDays } from "./convergence";
import { pathAndAlternates } from "./story";
import type { Phase } from "./chapters";

export interface WideTelling {
  mediaId: string;
  sourceName: string;
  title: string;
  overview: string | null;
  releasedAt: string | null;
}

/** No titles or synopses: the page renders those from the shielded Story. */
export interface Pick {
  mediaId: string;
  sourceName: string;
  releasedAt: string | null;
  span: string;
  onPath: boolean;
  why: string;
}

export interface PickYourTelling {
  /** The furthest chapter more than one telling in the wave covers. */
  chapter: Phase;
  chapterNumeral: string;
  picks: Array<Pick>;
}

const width = (t: { opens: Phase; reaches: Phase }) =>
  ["crime", "trail", "accused", "trial", "verdict", "after"].filter((p) => covers(t, p as Phase))
    .length;

/**
 * @param story every confirmed telling of the Story, for the path
 * @param wave  media ids of the converged Wave's tellings
 */
export function pickYourTelling(
  story: Array<WideTelling>,
  wave: Array<string>,
): PickYourTelling | null {
  const classified = story.map((t) => ({ ...t, ...classifyTelling(t) }));
  const ordered = watchOrder(classified);
  const alternates = pathAndAlternates(ordered, new Set());
  const inWave = ordered.filter((t) => wave.includes(t.mediaId));
  if (inWave.length < 2) return null;

  const phases = ["after", "verdict", "trial", "accused", "trail", "crime"] as const;
  const chapter = phases.find((p) => inWave.filter((t) => covers(t, p)).length > 1);
  if (!chapter) return null;

  const candidates = inWave.filter((t) => covers(t, chapter));
  // If every telling of the chapter is on the path, they complement each
  // other — each covers something the other doesn't — and there is nothing
  // to pick between.
  if (!candidates.some((t) => alternates.has(t.mediaId))) return null;
  const picked = candidates.find((t) => !alternates.has(t.mediaId)) ?? candidates[0];
  const otherSources = (sourceName: string, mediaId: string) =>
    ordered.filter((t) => t.sourceName === sourceName && t.mediaId !== mediaId);

  const picks = candidates.map((t): Pick => {
    const onPath = !alternates.has(t.mediaId);
    let why: string;
    if (onPath) {
      const rivals = candidates.filter((c) => c.mediaId !== t.mediaId);
      if (rivals.every((r) => width(t) > width(r)))
        why = `Why this one: it covers more of the story — ${chapterSpan(t.opens, t.reaches)}.`;
      else if (rivals.every((r) => r.releasedAt === t.releasedAt))
        why = "Same night, same ground. Either will do; this one is in your path.";
      else why = "Why this one: same ground, and it aired first.";
    } else {
      const same = otherSources(t.sourceName, t.mediaId)[0];
      if (same)
        why = `Same programme that told ${chapterSpan(same.opens, same.reaches)} — watch it for one voice start to finish.`;
      else if (t.releasedAt && picked.releasedAt && t.releasedAt !== picked.releasedAt)
        why = `An alternate angle on the same chapter, ${humanDays(
          Math.abs(daysBetween(picked.releasedAt, t.releasedAt)),
        )} ${t.releasedAt > picked.releasedAt ? "later" : "earlier"}.`;
      else why = "An alternate angle on the same chapter.";
    }
    return {
      mediaId: t.mediaId,
      sourceName: t.sourceName,
      releasedAt: t.releasedAt,
      span: chapterSpan(t.opens, t.reaches),
      onPath,
      why,
    };
  });

  return { chapter, chapterNumeral: numeral(chapter), picks };
}
