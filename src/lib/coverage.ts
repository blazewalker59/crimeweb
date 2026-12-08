/**
 * Has this case been covered before, and by whom?
 *
 * The one question CrimeWeb answers (ADR-0009). Pure, so the rules are unit
 * tested; the server loads a case's tellings and hands them here.
 *
 * ## Rules
 * - Only **confirmed** links count as prior coverage. A proposed link is a
 *   machine guess awaiting review; it is shown on the case page, labelled,
 *   but never turns "First time covered" into "Covered before".
 * - **Before** means an earlier air date. Something that aired the same day
 *   is not "before" (it shows under "since" with "same day").
 * - **Same program** means the same Source — Dateline revisiting its own case.
 *   Two exceptions keep it honest:
 *   - The episodes of one docuseries (series scope), or one season of a
 *     season-scope show, are parts of a single telling, never prior coverage
 *     of each other.
 *   - Documentary films share the `Documentary films` bucket, but each film
 *     is its own program.
 * - Every program counts as prior coverage — docuseries and films included —
 *   even though the Latest feed only lists episodic shows.
 * - Undated tellings can't be placed in time: they never count as prior.
 */

export const FILMS_SOURCE_ID = "src_films";

export type CaseScope = "episode" | "season" | "series";

export interface Telling {
  mediaId: string;
  sourceId: string;
  sourceName: string;
  caseScope: CaseScope;
  title: string;
  /** YYYY-MM-DD, or null when TMDb has no air date. */
  releasedAt: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  status: "confirmed" | "proposed";
}

/** What a reader calls the program: the show, or the film's own title. */
export function programName(t: Pick<Telling, "sourceId" | "sourceName" | "title">): string {
  return t.sourceId === FILMS_SOURCE_ID ? t.title : t.sourceName;
}

/** Identity of a program: the Source, except each film is its own. */
export function programKey(t: Pick<Telling, "sourceId" | "mediaId">): string {
  return t.sourceId === FILMS_SOURCE_ID ? `film:${t.mediaId}` : t.sourceId;
}

export const isFilm = (t: Pick<Telling, "sourceId">) => t.sourceId === FILMS_SOURCE_ID;

/**
 * Tellings that are parts of one telling: a docuseries' episodes, or one
 * season of a season-scope show. Null for episodic shows and films.
 */
export function partOfKey(
  t: Pick<Telling, "sourceId" | "caseScope" | "seasonNumber">,
): string | null {
  if (t.caseScope === "series") return t.sourceId;
  if (t.caseScope === "season") return `${t.sourceId}:s${t.seasonNumber ?? 0}`;
  return null;
}

const DAY = 86_400_000;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** A gap in days as a reader says it: "3 weeks", "8 months", "6 years". */
export function humanGap(days: number): string {
  const d = Math.abs(days);
  if (d === 0) return "same day";
  if (d < 14) return plural(d, "day");
  if (d < 60) return plural(Math.round(d / 7), "week");
  if (d < 730) return plural(Math.round(d / 30.44), "month");
  return plural(Math.round(d / 365.25), "year");
}

export interface RelatedTelling extends Telling {
  program: string;
  sameProgram: boolean;
  /** Days from the subject to this telling: negative is earlier. */
  gapDays: number;
  /** "6 years earlier", "3 weeks later", "same day". */
  gap: string;
}

export interface ProgramTally {
  key: string;
  name: string;
  film: boolean;
  sameProgram: boolean;
  count: number;
  /** Distinct air years, ascending. */
  years: Array<number>;
  /** Most recent air date among the counted tellings. */
  lastDate: string;
}

export interface CoverageSummary {
  status: "first" | "before";
  /** Earlier tellings, newest first. */
  prior: Array<RelatedTelling>;
  /** Same day or later, oldest first — on an old row, what came next. */
  since: Array<RelatedTelling>;
  /** The subject's own program, if it covered the case before (0 or 1). */
  sameProgram: Array<ProgramTally>;
  /** Every other program that covered it before, most recent first. */
  otherPrograms: Array<ProgramTally>;
}

type Subject = Pick<
  Telling,
  "mediaId" | "sourceId" | "caseScope" | "seasonNumber" | "releasedAt" | "title"
>;

function relate(subject: Subject, t: Telling): RelatedTelling {
  const gapDays =
    subject.releasedAt && t.releasedAt ? daysBetween(subject.releasedAt, t.releasedAt) : 0;
  const gap =
    gapDays === 0 ? "same day" : `${humanGap(gapDays)} ${gapDays < 0 ? "earlier" : "later"}`;
  return {
    ...t,
    program: programName(t),
    sameProgram: programKey(t) === programKey(subject),
    gapDays,
    gap,
  };
}

function tally(list: Array<RelatedTelling>): Array<ProgramTally> {
  const byKey = new Map<string, ProgramTally>();
  for (const t of list) {
    const key = programKey(t);
    const year = Number(t.releasedAt!.slice(0, 4));
    const cur = byKey.get(key);
    if (!cur) {
      byKey.set(key, {
        key,
        name: t.program,
        film: isFilm(t),
        sameProgram: t.sameProgram,
        count: 1,
        years: [year],
        lastDate: t.releasedAt!,
      });
      continue;
    }
    cur.count++;
    if (!cur.years.includes(year)) cur.years.push(year);
    if (t.releasedAt! > cur.lastDate) cur.lastDate = t.releasedAt!;
  }
  for (const t of byKey.values()) t.years.sort((a, b) => a - b);
  return [...byKey.values()].sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1));
}

/** Collapse a docuseries' episodes into one telling for counting. */
function onePerPart(list: Array<RelatedTelling>): Array<RelatedTelling> {
  const seen = new Set<string>();
  return list.filter((t) => {
    const part = partOfKey(t);
    if (!part) return true;
    if (seen.has(part)) return false;
    seen.add(part);
    return true;
  });
}

/**
 * How `subject` sits against every other telling of the same case.
 * `tellings` may include the subject and proposed links; both are skipped.
 */
export function coverageOf(subject: Subject, tellings: Array<Telling>): CoverageSummary {
  const subjectPart = partOfKey(subject);
  const others = tellings.filter(
    (t) =>
      t.mediaId !== subject.mediaId &&
      t.status === "confirmed" &&
      t.releasedAt !== null &&
      !(subjectPart && partOfKey(t) === subjectPart),
  );

  const related = others.map((t) => relate(subject, t));
  const isPrior = (t: RelatedTelling) =>
    subject.releasedAt === null ? true : t.releasedAt! < subject.releasedAt;

  // Oldest-first for collapsing, so a docuseries is dated by its first episode.
  const byDate = [...related].sort((a, b) => (a.releasedAt! < b.releasedAt! ? -1 : 1));
  const prior = onePerPart(byDate.filter(isPrior)).reverse();
  const since = onePerPart(byDate.filter((t) => !isPrior(t)));

  const tallies = tally(prior);
  return {
    status: prior.length > 0 ? "before" : "first",
    prior,
    since,
    sameProgram: tallies.filter((t) => t.sameProgram),
    otherPrograms: tallies.filter((t) => !t.sameProgram),
  };
}

/** "Dateline 2019", "48 Hours 2016, 2021", "Making a Murderer 2015". */
export function tallyLabel(t: ProgramTally): string {
  const years = t.years.slice(-3);
  return `${t.name} ${t.years.length > 3 ? "… " : ""}${years.join(", ")}`;
}

// ── The case page ────────────────────────────────────────────────────────────

export type CaseEntryNote =
  /** The first time anyone covered the case. */
  | "first"
  /** This program's first time, after another program covered it. */
  | "new-program"
  /** This program covered it before: a revisit. */
  | "revisit";

export interface CaseEntry {
  /** A docuseries is one entry; everything else is one telling. */
  tellings: Array<Telling>;
  program: string;
  sourceId: string;
  film: boolean;
  /** First air date of the entry (a docuseries' first episode). */
  releasedAt: string | null;
  /** Last air date, for a docuseries spanning years. */
  lastReleasedAt: string | null;
  proposed: boolean;
  /** Among confirmed, dated entries; null for proposed or undated ones. */
  note: CaseEntryNote | null;
  /** For a revisit: which time this program told it (2 = second). */
  ordinal: number | null;
}

export interface CaseOverview {
  entries: Array<CaseEntry>;
  programs: Array<{ key: string; name: string; count: number }>;
  firstDate: string | null;
  lastDate: string | null;
}

/**
 * Every telling of one case, newest first, a docuseries folded into one
 * entry, each marked as the first coverage, a new program or a revisit.
 */
export function caseOverview(tellings: Array<Telling>): CaseOverview {
  const groups = new Map<string, Array<Telling>>();
  for (const t of tellings) {
    const key = `${t.status}|${partOfKey(t) ?? t.mediaId}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }

  const entries: Array<CaseEntry> = [...groups.values()].map((list) => {
    const parts = [...list].sort(
      (a, b) =>
        (a.releasedAt ?? "9999").localeCompare(b.releasedAt ?? "9999") ||
        (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) ||
        (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0),
    );
    const dated = parts.filter((p) => p.releasedAt);
    const head = parts[0];
    return {
      tellings: parts,
      program: programName(head),
      sourceId: head.sourceId,
      film: isFilm(head),
      releasedAt: dated[0]?.releasedAt ?? null,
      lastReleasedAt: dated.at(-1)?.releasedAt ?? null,
      proposed: head.status === "proposed",
      note: null,
      ordinal: null,
    };
  });

  // Annotate in air order.
  const ordered = entries
    .filter((e) => !e.proposed && e.releasedAt)
    .sort((a, b) => (a.releasedAt! < b.releasedAt! ? -1 : 1));
  const told = new Map<string, number>();
  for (const e of ordered) {
    const key = programKey(e.tellings[0]);
    const n = (told.get(key) ?? 0) + 1;
    told.set(key, n);
    e.ordinal = n;
    e.note = n > 1 ? "revisit" : ordered[0] === e ? "first" : "new-program";
    // Same-day ties with the very first entry are also firsts.
    if (n === 1 && e.releasedAt === ordered[0].releasedAt) e.note = "first";
  }

  entries.sort(
    (a, b) =>
      (b.releasedAt ?? "").localeCompare(a.releasedAt ?? "") ||
      Number(a.proposed) - Number(b.proposed),
  );

  const programs = new Map<string, { key: string; name: string; count: number }>();
  for (const e of entries) {
    if (e.proposed) continue;
    const key = programKey(e.tellings[0]);
    const p = programs.get(key) ?? { key, name: e.program, count: 0 };
    p.count++;
    programs.set(key, p);
  }

  const dates = ordered.map((e) => e.releasedAt!);
  return {
    entries,
    programs: [...programs.values()].sort((a, b) => b.count - a.count),
    firstDate: dates[0] ?? null,
    lastDate: ordered.length
      ? ordered.reduce((m, e) => (e.lastReleasedAt! > m ? e.lastReleasedAt! : m), dates[0])
      : null,
  };
}
