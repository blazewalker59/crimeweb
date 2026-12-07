/**
 * The Now Following shelf (ADR-0006): the home screen, assembled from Story
 * views that already have the reader's spoiler shield applied.
 *
 * Pure. Rows, in order: the story you're in the middle of, new chapters in
 * stories you follow, the rest of what you follow, the nights stories broke
 * wide, stories that just premiered, and stories still waiting for an ending.
 * A reader who follows nothing gets the discovery rows with a featured story
 * that broke wide in place of "continue".
 */
import { numeral } from "./chapters";
import { humanDays } from "./convergence";
import { plain } from "./spoiler-shield";
import { FILMS_SOURCE_NAME } from "./story";
import type { Convergence } from "./convergence";
import type { Redacted } from "./spoiler-shield";
import type { StoryView, TellingView } from "./story";

export type Pip = "seen" | "told" | "untold";

export interface StoryCard {
  id: string;
  title: string;
  occurredYear: number | null;
  location: string | null;
  sources: Array<string>;
  pips: Array<Pip>;
  progressLabel: string;
  next: {
    sourceName: string;
    title: Redacted;
    numeral: string;
    chapter: Redacted;
    releasedAt: string | null;
  } | null;
  brokeWide: boolean;
  ended: boolean;
  following: boolean;
  newCount: number;
  newGoesEarlier: boolean;
  latestAt: string | null;
  logline: Redacted;
  tellings: number;
  shield: boolean;
}

export function toCard(s: StoryView): StoryCard {
  const pips = s.chapters.map((ch): Pip =>
    ch.state === "seen" ? "seen" : ch.state === "untold" ? "untold" : "told",
  );
  const nextChapter = s.next ? s.chapters.find((ch) => ch.isNext) : undefined;
  const total = s.chapters.length;
  const progressLabel =
    s.progress.watched === 0
      ? "Not started"
      : s.next === null
        ? "Caught up"
        : `Ch. ${nextChapter?.numeral ?? numeral(s.next.opens)} of ${romanTotal(total)}`;
  const opener = s.order[0];
  return {
    id: s.id,
    title: s.title,
    occurredYear: s.occurredYear,
    location: s.location,
    sources: s.sources,
    pips,
    progressLabel,
    next: s.next
      ? {
          sourceName: s.next.sourceName,
          title: s.next.title,
          numeral: nextChapter?.numeral ?? numeral(s.next.opens),
          chapter: nextChapter?.title ?? plain(""),
          releasedAt: s.next.releasedAt,
        }
      : null,
    brokeWide: s.brokeWide,
    ended: s.ended,
    following: s.following,
    newCount: s.newCount,
    newGoesEarlier: s.newGoesEarlier,
    latestAt: s.latestAt,
    logline: opener ? firstSentence(opener.overview) : [],
    tellings: s.order.length,
    shield: s.shield,
  };
}

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
const romanTotal = (n: number) => ROMAN[n] ?? String(n);

/** The first sentence of a redacted text, segments intact. */
export function firstSentence(r: Redacted): Redacted {
  const out: Redacted = [];
  for (const seg of r) {
    if (!("text" in seg)) {
      out.push(seg);
      continue;
    }
    const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(seg.text);
    if (m) {
      out.push({ text: m[0] });
      return out;
    }
    out.push(seg);
  }
  return out;
}

export interface NewChapter {
  card: StoryCard;
  telling: TellingView;
  /** The path in watch order, marking the new telling and what's watched. A
   *  new telling that only retells covered chapters is shown as an alternate. */
  path: Array<{
    title: Redacted;
    sourceName: string;
    watched: boolean;
    isNew: boolean;
    alternate: boolean;
  }>;
  untold: Array<string>;
}

export interface WideCard {
  card: StoryCard;
  relay: string;
  lagLabel: string;
  convergedAt: string;
}

export interface Shelf {
  hero: { card: StoryCard; story: StoryView } | null;
  /** Shown when the reader follows nothing yet. */
  featured: { card: StoryCard; story: StoryView } | null;
  newChapters: Array<NewChapter>;
  following: Array<StoryCard>;
  brokeWide: Array<WideCard>;
  brokeWideTotal: number;
  premieres: Array<StoryCard>;
  waiting: Array<StoryCard>;
}

/** "Same night", "1 day apart", "35 days". */
export function lagLabel(c: Convergence): string {
  const lag = c.wave.arrivals[1]?.lagDays ?? 0;
  if (lag === 0) return "Same night";
  if (lag === 1) return "1 day apart";
  return humanDays(lag);
}

/** "20/20 → Dateline", or "20/20 + Dateline" for a same-night tie. */
export function relayLabel(c: Convergence): string {
  const parts: Array<string> = [];
  c.wave.arrivals.forEach((a, i) => {
    const name = a.sourceName === FILMS_SOURCE_NAME ? "Film" : a.sourceName;
    if (i === 0) parts.push(name);
    else parts.push(`${a.lagDays === 0 ? "+" : "→"} ${name}`);
  });
  return parts.join(" ");
}

const byLatest = (a: StoryView, b: StoryView) =>
  (b.latestAt ?? "").localeCompare(a.latestAt ?? "") || a.title.localeCompare(b.title);

export function composeShelf(
  stories: Array<StoryView>,
  convergences: Array<Convergence>,
  limits = { wide: 5, premieres: 5, waiting: 8 },
): Shelf {
  const told = stories.filter((s) => s.order.length > 0);
  const byId = new Map(told.map((s) => [s.id, s]));

  const followed = told
    .filter((s) => s.following)
    .sort((a, b) => b.newCount - a.newCount || byLatest(a, b));

  // The hero is a story you're in the middle of; failing that, any you follow
  // that still has something to watch.
  const heroStory =
    followed.find((s) => s.next !== null && s.progress.watched > 0) ??
    followed.find((s) => s.next !== null) ??
    null;

  const newChapters = followed
    .filter((s) => s.newCount > 0)
    .flatMap((s): Array<NewChapter> => {
      const telling = s.order.find((t) => t.isNew);
      if (!telling) return [];
      return [
        {
          card: toCard(s),
          telling,
          path: s.order
            .filter((t) => !t.alternate || t.mediaId === telling.mediaId)
            .map((t) => ({
              title: t.title,
              sourceName: t.sourceName,
              watched: t.watched,
              isNew: t.isNew,
              alternate: t.alternate,
            })),
          untold: s.chapters.filter((ch) => ch.state === "untold").map((ch) => ch.numeral),
        },
      ];
    });

  const wide = convergences.flatMap((c): Array<WideCard> => {
    const s = byId.get(c.caseId);
    if (!s || c.wave.convergedAt === null) return [];
    return [
      {
        card: toCard(s),
        relay: relayLabel(c),
        lagLabel: lagLabel(c),
        convergedAt: c.wave.convergedAt,
      },
    ];
  });
  // One card per story, newest convergence first.
  const seen = new Set<string>();
  const brokeWide = wide.filter((w) => !seen.has(w.card.id) && seen.add(w.card.id));

  const featuredStory =
    followed.length === 0 && brokeWide.length > 0 ? (byId.get(brokeWide[0].card.id) ?? null) : null;

  const premieres = told
    // One programme, however many episodes: a docuseries alone is still a
    // story told once.
    .filter((s) => s.sources.length === 1)
    .sort(byLatest)
    .slice(0, limits.premieres);
  // A row never repeats the one above it: a story told once is usually
  // still waiting for its ending too, and showing it twice wastes the row.
  const shown = new Set(premieres.map((s) => s.id));

  return {
    hero: heroStory ? { card: toCard(heroStory), story: heroStory } : null,
    featured: featuredStory ? { card: toCard(featuredStory), story: featuredStory } : null,
    newChapters,
    following: followed.map(toCard),
    brokeWide: brokeWide.slice(0, limits.wide),
    brokeWideTotal: brokeWide.length,
    premieres: premieres.map(toCard),
    waiting: told
      .filter((s) => !s.ended && !shown.has(s.id))
      .sort((a, b) => Number(b.following) - Number(a.following) || byLatest(a, b))
      .slice(0, limits.waiting)
      .map(toCard),
  };
}
