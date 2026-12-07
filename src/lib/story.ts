/**
 * The Story read model (ADR-0006): a Case told as chapters, with a watch
 * order, the reader's progress through it, and the spoiler shield applied.
 *
 * Pure. The server loads rows and the reader's state, calls `buildStory`, and
 * ships the result; nothing sealed ever leaves this function as text.
 */
import {
  PHASES,
  PHASE_TITLES,
  airOrder,
  chapterSpan,
  classifyTelling,
  covers,
  isEnded,
  numeral,
  phaseIndex,
  spans,
  storyPhases,
  watchOrder,
} from "./chapters";
import { daysBetween, humanDays } from "./convergence";
import {
  isPastPlace,
  isProtectedPerson,
  plain,
  protectedNames,
  readerPlace,
  redact,
  sealWhole,
} from "./spoiler-shield";
import type { Phase } from "./chapters";
import type { Wave } from "./convergence";
import type { EffectiveNarration, Provenance } from "./narration";
import type { Person, Redacted, ShieldMode } from "./spoiler-shield";

export interface StoryCase {
  id: string;
  displayTitle: string;
  summary: string | null;
  location: string | null;
  occurredYear: number | null;
  isProvisional: boolean;
}

export interface TellingRow {
  mediaId: string;
  sourceName: string;
  title: string;
  overview: string | null;
  stillPath: string | null;
  kind: "episode" | "film";
  /** YYYY-MM-DD or null. */
  releasedAt: string | null;
  status: "confirmed" | "proposed";
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  /** The Source's case scope (ADR-0005). `series`/`season` mean a docuseries:
   *  its episodes are chapters of one telling, watched in order. */
  caseScope?: "episode" | "season" | "series";
}

/** The films bucket is a Source in the model, not a programme to a reader. */
export const FILMS_SOURCE_NAME = "Documentary films";

/** What the reader calls where a telling came from: a programme, or "Film". */
export const programmeName = (t: { sourceName: string; kind: "episode" | "film" }) =>
  t.kind === "film" || t.sourceName === FILMS_SOURCE_NAME ? "Film" : t.sourceName;

const isSerial = (t: TellingRow) => t.caseScope === "series" || t.caseScope === "season";

/**
 * Classify every telling, then keep each docuseries in episode order. Its
 * episodes are chapters of one telling: a later episode never opens earlier,
 * or reaches less far, than the one before it. Without this, a quiet middle
 * episode whose synopsis names no phase would sort back to Chapter I.
 */
export function classifyTellings<T extends TellingRow>(
  rows: Array<T>,
  narration: EffectiveNarration | null = null,
) {
  const out = rows.map((t) => {
    const c = classifyTelling(t);
    // An AI span (validated never to reach less far than the heuristic) is
    // laid over the classification before docuseries smoothing; a human's
    // span after it, below, so an editor's word is final.
    const ai = narration?.spans[t.mediaId];
    const span = ai?.by === "ai" ? { opens: ai.opens, reaches: ai.reaches, skips: ai.skips } : {};
    return {
      ...t,
      ...c,
      ...span,
      spanBy: (ai?.by === "ai" ? "ai" : "heuristic") as SpanSource,
      serial: isSerial(t),
    };
  });
  const groups = new Map<string, typeof out>();
  for (const t of out) {
    if (!t.serial) continue;
    const key = `${t.sourceName}|${t.caseScope === "season" ? (t.seasonNumber ?? 0) : ""}`;
    const g = groups.get(key) ?? [];
    g.push(t);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    g.sort(
      (a, b) =>
        (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) ||
        (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0),
    );
    let opens = 0;
    let reaches = 0;
    for (const t of g) {
      opens = Math.max(opens, phaseIndex(t.opens));
      reaches = Math.max(reaches, opens, phaseIndex(t.reaches));
      t.opens = PHASES[opens];
      t.reaches = PHASES[reaches];
    }
  }
  for (const t of out) {
    const human = narration?.spans[t.mediaId];
    if (human?.by !== "human") continue;
    t.opens = human.opens;
    t.reaches = human.reaches;
    t.skips = human.skips;
    t.spanBy = "human";
  }
  return out;
}

/** Where a telling's span came from. */
export type SpanSource = "heuristic" | "ai" | "human";

export interface ReaderState {
  /** Media ids this reader has marked watched (any case; filtered here). */
  watched: Set<string>;
  /** Null when not following. Dates are YYYY-MM-DD. */
  following: { since: string; lastSeenAt: string | null } | null;
  /** The effective shield: the story override if set, else the user default. */
  shield: boolean;
}

export interface TellingView {
  mediaId: string;
  sourceName: string;
  title: Redacted;
  overview: Redacted;
  /** Withheld when sealed: a still can show a courtroom. */
  stillPath: string | null;
  kind: "episode" | "film";
  releasedAt: string | null;
  opens: Phase;
  reaches: Phase;
  span: string;
  watched: boolean;
  /** Reaches past the reader's place with the shield up. */
  sealed: boolean;
  /** Chapters inside the span it passes over (a plea: no trial). Empty when
   *  sealed — that there was no trial gives the plea away. */
  skips: Array<Phase>;
  /** Aired since the follower last looked. */
  isNew: boolean;
  /** 1-based position by air date. */
  airRank: number;
  /** Covers nothing the path does not already cover: an alternate angle. */
  alternate: boolean;
  /** "S1 E3" for a docuseries episode; null otherwise. */
  episodeLabel: string | null;
}

/**
 * `skipped`: no telling tells it, but the story went past it — a guilty plea
 * means there was no trial. Never shipped for a sealed chapter: that there was
 * no trial gives the plea away, so a sealed skipped chapter reads `unseen`.
 */
export type ChapterState = "seen" | "unseen" | "untold" | "skipped";

export interface ChapterView {
  phase: Phase;
  numeral: string;
  title: Redacted;
  /** The chapter name itself is sealed. */
  sealed: boolean;
  state: ChapterState;
  /** The chapter the reader's next telling picks up at. */
  isNext: boolean;
  /** The chapter's logline, or a synopsis clause that evidences it. */
  narration: Redacted | null;
  /** The programme whose synopsis the narration quotes; null for written copy. */
  narratedBy: string | null;
  /** Who wrote the title and logline: the heuristic, the AI or an editor. */
  copyBy: "heuristic" | Provenance;
  tellings: Array<string>;
}

export interface StoryView {
  id: string;
  title: string;
  location: string | null;
  occurredYear: number | null;
  isProvisional: boolean;
  summary: string | null;
  shield: boolean;
  following: boolean;
  /** Index into the chapter phases of the reader's place. */
  place: number;
  placeTitle: string;
  chapters: Array<ChapterView>;
  /** Confirmed tellings in watch order (path first, then alternates in place). */
  order: Array<TellingView>;
  next: TellingView | null;
  /** Proposed links: shown, never ordered or counted. */
  unconfirmed: Array<TellingView>;
  people: Array<{ name: Redacted; role: string }>;
  progress: {
    chapters: number;
    told: number;
    seen: number;
    watched: number;
    tellings: number;
  };
  ended: boolean;
  /** The ending exists but lies past the reader's place. */
  endingSealed: boolean;
  /** Days between the first and latest tellings, or null with fewer than two. */
  spanDays: number | null;
  sources: Array<string>;
  orderNote: string;
  ordersDiffer: boolean;
  waveLines: Array<string>;
  previously: Array<{ sourceName: string; title: string; line: string }>;
  /**
   * The written "Previously on…": the recap tier for the reader's place —
   * never a later one, whatever the shield says. Null with nothing watched
   * or no narration for that far.
   */
  recap: { text: Redacted; through: Phase; by: Provenance } | null;
  /** Whether any chapter copy or span on this page came from narration. */
  narratedBy: { ai: boolean; human: boolean };
  /** A new telling slots in BEFORE something the reader already watched. */
  newGoesEarlier: boolean;
  newCount: number;
  latestAt: string | null;
  brokeWide: boolean;
}

export const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const fmtMonth = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** The first sentence or two of a synopsis, for the "Previously on" recap. */
export function recapLine(overview: string | null, maxSentences = 2): string {
  if (!overview) return "";
  const s = overview.match(/[^.!?]+[.!?]+["”’]?/g) ?? [overview];
  return s
    .slice(0, maxSentences)
    .map((x) => x.trim())
    .join(" ");
}

/**
 * Waves narrated in the present tense, for the Story's "as it aired" column.
 * Names programmes and dates only — nothing the shield would seal.
 */
export function narrateWaves(waves: Array<Wave>): Array<string> {
  const lines: Array<string> = [];
  waves.forEach((w, i) => {
    const lead = w.arrivals.filter((a) => a.lagDays === 0).map((a) => a.sourceName);
    const followers = w.arrivals.filter((a) => a.lagDays > 0);
    const leadNames = joinNames(lead);
    let opening: string;
    if (i === 0) {
      opening =
        lead.length > 1
          ? `${leadNames} tell it the same night, ${fmtDay(w.start)}.`
          : `${leadNames} tells it first, on ${fmtDay(w.start)}.`;
    } else {
      const quiet = humanDays(w.revivalAfterDays ?? 0);
      opening = `The story goes quiet for ${quiet}. Then ${leadNames} ${
        lead.length > 1 ? "bring" : "brings"
      } it back, ${fmtDay(w.start)} — a revival.`;
    }
    lines.push(opening);
    for (const f of followers) {
      lines.push(`${f.sourceName} follows ${humanDays(f.lagDays)} later.`);
    }
    if (w.convergedAt !== null) {
      lines.push(
        lead.length > 1 && followers.length === 0
          ? "Two programmes, one night: it breaks wide."
          : `By ${fmtDay(w.convergedAt)} it has broken wide.`,
      );
    }
  });
  return lines;
}

function joinNames(names: Array<string>): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Split the ordered tellings into the path and its alternates. Watched
 * tellings always stay on the path — the reader chose them — and any other
 * telling whose chapters the path already covers becomes an alternate angle,
 * so the watch order never nags anyone to watch the same chapter twice.
 */
export function pathAndAlternates<
  T extends { mediaId: string; opens: Phase; reaches: Phase; serial?: boolean },
>(ordered: Array<T>, watched: Set<string>): Set<string> {
  const covered = new Set<Phase>();
  const onPath = new Set<string>();
  const add = (t: T) => {
    onPath.add(t.mediaId);
    for (const p of spanPhases(t)) covered.add(p);
  };
  // Watched tellings, and every episode of a docuseries — it is watched
  // through, not dipped into — are always on the path.
  for (const t of ordered) if (watched.has(t.mediaId) || t.serial) add(t);
  for (const t of ordered) {
    if (onPath.has(t.mediaId)) continue;
    if (spanPhases(t).some((p) => !covered.has(p))) add(t);
  }
  return new Set(ordered.filter((t) => !onPath.has(t.mediaId)).map((t) => t.mediaId));
}

const spanPhases = (t: { opens: Phase; reaches: Phase }): Array<Phase> =>
  (["crime", "trail", "accused", "trial", "verdict", "after"] as const).filter((p) => covers(t, p));

export interface BuildInput {
  case: StoryCase;
  people: Array<Person>;
  tellings: Array<TellingRow>;
  waves: Array<Wave>;
  reader: ReaderState;
  /** The cached narration (draft + edits), if the cron has written one. */
  narration?: EffectiveNarration | null;
}

export function buildStory({
  case: c,
  people,
  tellings,
  waves,
  reader,
  narration = null,
}: BuildInput): StoryView {
  const mode: ShieldMode = reader.shield ? "seal" : "reveal";
  const classified = classifyTellings(tellings, narration);
  const confirmed = classified.filter((t) => t.status === "confirmed");
  const ordered = watchOrder(confirmed);
  const aired = airOrder(confirmed);
  const airRank = new Map(aired.map((t, i) => [t.mediaId, i + 1]));
  const alternates = pathAndAlternates(ordered, reader.watched);

  const watchedReaches = ordered.filter((t) => reader.watched.has(t.mediaId)).map((t) => t.reaches);
  const place = readerPlace(watchedReaches);
  // Once the reader has watched a telling that reaches the accused, who was
  // accused is no longer a spoiler — later tellings may name them.
  const names = place >= phaseIndex("accused") ? [] : protectedNames(people, c.displayTitle);
  const phases = storyPhases(confirmed);
  const lastSeen = reader.following
    ? (reader.following.lastSeenAt ?? reader.following.since)
    : null;

  const view = (t: (typeof classified)[number]): TellingView => {
    const watched = reader.watched.has(t.mediaId);
    // Something the reader watched cannot spoil them; anything reaching past
    // their place can — sealed only if the shield is up, marked if not.
    const past = !watched && isPastPlace(t.reaches, place);
    const sealed = past && reader.shield;
    const r = (text: string) => (past ? redact(text, names, mode) : plain(text));
    return {
      mediaId: t.mediaId,
      sourceName: programmeName(t),
      title: r(t.title),
      overview: t.overview ? r(t.overview) : [],
      stillPath: sealed ? null : t.stillPath,
      kind: t.kind,
      releasedAt: t.releasedAt,
      opens: t.opens,
      reaches: t.reaches,
      span: chapterSpan(t.opens, t.reaches),
      watched,
      sealed,
      skips: sealed ? [] : t.skips,
      isNew: lastSeen !== null && !watched && t.releasedAt !== null && t.releasedAt > lastSeen,
      airRank: airRank.get(t.mediaId) ?? 0,
      alternate: alternates.has(t.mediaId),
      episodeLabel:
        t.serial && t.episodeNumber != null ? `S${t.seasonNumber ?? 1} E${t.episodeNumber}` : null,
    };
  };

  const order = ordered.map(view);
  const byId = new Map(order.map((t) => [t.mediaId, t]));
  const path = order.filter((t) => !t.alternate);
  const anyWatched = order.some((t) => t.watched);
  const next =
    path.find((t) => !t.watched && (!anyWatched || phaseIndex(t.reaches) > place)) ?? null;
  const nextPhase = next
    ? (phases.find((p) => covers(next, p) && phaseIndex(p) > (anyWatched ? place : -1)) ??
      next.opens)
    : null;

  // One synopsis clause often evidences two phases ("evidence ... tracks the
  // accused killer's movements"); narrate each clause once, in the earliest
  // chapter it fits.
  const narrated = new Set<string>();
  const seenPassedOver = new Set<Phase>();
  const chapters: Array<ChapterView> = phases.map((phase) => {
    const inChapter = ordered.filter((t) => covers(t, phase));
    const passedOver = inChapter.length === 0 && ordered.some((t) => spans(t, phase));
    // A passed-over chapter is "seen" once the reader has watched a telling
    // that goes past it; otherwise only by watching a telling that tells it.
    const seen = (passedOver ? ordered.filter((t) => spans(t, phase)) : inChapter).some((t) =>
      reader.watched.has(t.mediaId),
    );
    const past = isPastPlace(phase, place);
    const sealedChapter = past && reader.shield;
    if (passedOver && seen) seenPassedOver.add(phase);
    const state: ChapterState =
      inChapter.length === 0 && !passedOver
        ? "untold"
        : passedOver
          ? sealedChapter
            ? "unseen"
            : "skipped"
          : seen
            ? "seen"
            : "unseen";
    // Narrate from a telling that names this phase outright, preferring one
    // on the reader's path.
    const fresh = (t: (typeof ordered)[number]) => {
      const e = t.evidence[phase];
      return e !== undefined && !narrated.has(e);
    };
    const narrator =
      inChapter.find((t) => fresh(t) && !alternates.has(t.mediaId)) ?? inChapter.find(fresh);
    if (narrator?.evidence[phase]) narrated.add(narrator.evidence[phase]);
    const narratorView = narrator ? byId.get(narrator.mediaId) : undefined;
    const evidence = narrator?.evidence[phase] ?? null;
    // Written copy (AI or an editor) for a chapter the story actually tells.
    const copy = state !== "untold" ? narration?.chapters[phase] : undefined;
    const titleText = copy?.title ?? PHASE_TITLES[phase];
    // Before the accused, written copy is redacted as a telling past the
    // place would be: validation keeps names and outcomes out, and this is
    // the belt to its braces.
    const writtenRedacted = (text: string) =>
      past || place < phaseIndex("accused") ? redact(text, names, mode) : plain(text);
    return {
      phase,
      numeral: numeral(phase),
      // A sealed title is sealed at the length of the generic name, so the
      // length of a written title gives nothing away either.
      title: past
        ? reader.shield
          ? sealWhole(PHASE_TITLES[phase], mode)
          : sealWhole(titleText, mode)
        : plain(titleText),
      sealed: past && reader.shield,
      state,
      isNext: phase === nextPhase,
      // A sealed chapter ships no narration at all: even a redacted sentence
      // about the trial says there was one.
      narration:
        past && reader.shield
          ? null
          : copy?.logline
            ? writtenRedacted(copy.logline)
            : evidence === null
              ? null
              : narratorView && !narratorView.watched && isPastPlace(narratorView.reaches, place)
                ? redact(evidence, names, mode)
                : plain(evidence),
      narratedBy: copy?.logline ? null : (narrator?.sourceName ?? null),
      copyBy: copy && (copy.title || copy.logline) ? copy.by : "heuristic",
      // A sealed passed-over chapter lists the tellings that go past it, as if
      // they told it: an empty list would give the plea away.
      tellings: (passedOver && sealedChapter
        ? ordered.filter((t) => spans(t, phase))
        : inChapter
      ).map((t) => t.mediaId),
    };
  });

  const ended = isEnded(confirmed);
  const endingPhase = ended
    ? ([...confirmed].sort((a, b) => phaseIndex(b.reaches) - phaseIndex(a.reaches))[0]?.reaches ??
      null)
    : null;

  const dates = aired.flatMap((t) => (t.releasedAt ? [t.releasedAt] : []));
  const first = ordered[0];
  const firstAired = aired[0];
  const ordersDiffer =
    ordered.length > 1 && ordered.some((t, i) => aired[i]?.mediaId !== t.mediaId);

  let orderNote: string;
  if (ordered.length === 0) orderNote = "No programme has told this story yet.";
  else if (ordered.length === 1)
    orderNote = `One telling so far: ${first.sourceName}, ${first.releasedAt ? fmtMonth(first.releasedAt) : "undated"}.`;
  else if (!ordersDiffer)
    orderNote = "Here, story order and air order agree: watch them as they aired.";
  else if (first.mediaId !== firstAired.mediaId)
    orderNote = `${firstAired.sourceName} got there first${
      firstAired.releasedAt ? `, in ${fmtMonth(firstAired.releasedAt)}` : ""
    } — but ${first.sourceName}'s telling stops earlier in the story. Watch it first.`;
  else
    orderNote = "The first to air is still the place to start — but after that, the order changes.";

  const newOnes = order.filter((t) => t.isNew);
  const watchedIdx = order.map((t, i) => (t.watched ? i : -1)).filter((i) => i >= 0);
  const newGoesEarlier = newOnes.some((n) => watchedIdx.some((w) => order.indexOf(n) < w));

  const sources = [
    ...new Set(aired.map((t) => (programmeName(t) === "Film" ? "a film" : t.sourceName))),
  ];

  return {
    id: c.id,
    title: c.displayTitle,
    location: c.location,
    occurredYear: c.occurredYear,
    isProvisional: c.isProvisional,
    summary: c.summary,
    shield: reader.shield,
    following: reader.following !== null,
    place,
    placeTitle: PHASE_TITLES[phases[Math.min(place, phases.length - 1)]],
    chapters,
    order,
    next,
    unconfirmed: classified.filter((t) => t.status === "proposed").map(view),
    people: people.map((p) => ({
      name:
        isProtectedPerson(p, c.displayTitle) && place < phaseIndex("accused")
          ? sealWhole(p.name, mode)
          : plain(p.name),
      role: roleLabel(p.role),
    })),
    progress: {
      chapters: chapters.length,
      told: chapters.filter((ch) => ch.state !== "untold").length,
      seen: chapters.filter((ch) => ch.state === "seen" || seenPassedOver.has(ch.phase)).length,
      watched: order.filter((t) => t.watched).length,
      tellings: order.length,
    },
    ended,
    endingSealed: endingPhase !== null && isPastPlace(endingPhase, place) && reader.shield,
    spanDays: dates.length > 1 ? daysBetween(dates[0], dates[dates.length - 1]) : null,
    sources,
    orderNote,
    ordersDiffer,
    waveLines: narrateWaves(waves),
    previously: order
      .filter((t) => t.watched)
      .map((t) => {
        const row = classified.find((x) => x.mediaId === t.mediaId);
        return {
          sourceName: t.sourceName,
          title: row?.title ?? "",
          line: recapLine(row?.overview ?? null),
        };
      })
      .filter((p) => p.line.length > 0),
    recap: recapFor(narration, anyWatched, phases, place, (text) =>
      // Validation keeps the accused out of early tiers; an editor's tier is
      // not validated, so it is redacted the way early copy is.
      place < phaseIndex("accused") ? redact(text, names, mode) : plain(text),
    ),
    narratedBy: {
      ai: classified.some((t) => t.spanBy === "ai") || chapters.some((ch) => ch.copyBy === "ai"),
      human:
        classified.some((t) => t.spanBy === "human") ||
        chapters.some((ch) => ch.copyBy === "human"),
    },
    newGoesEarlier,
    newCount: newOnes.length,
    latestAt: dates.at(-1) ?? null,
    brokeWide: waves.some((w) => w.convergedAt !== null),
  };
}

/**
 * The recap tier for the reader's place: the furthest tier at or before it.
 * Tiers are written per chapter precisely so this never needs a reader-
 * specific generation. Nothing watched, nothing to recap.
 */
function recapFor(
  narration: EffectiveNarration | null,
  anyWatched: boolean,
  phases: Array<Phase>,
  place: number,
  shown: (text: string) => Redacted,
): StoryView["recap"] {
  if (!narration || !anyWatched) return null;
  for (let i = Math.min(place, phases.length - 1); i >= 0; i--) {
    const tier = narration.recap[phases[i]];
    if (tier) return { text: shown(tier.text), through: phases[i], by: tier.by };
  }
  return null;
}

function roleLabel(role: string): string {
  switch (role) {
    case "victim":
      return "the victim";
    case "perpetrator":
      return "the accused";
    case "suspect":
      return "a suspect";
    default:
      return "in the story";
  }
}
