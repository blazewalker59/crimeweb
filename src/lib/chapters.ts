/**
 * Chapters: where in a Story each Telling begins and ends (ADR-0006).
 *
 * A Story moves through six phases — the crime, the trail, the accused, the
 * trial, the verdict, and what came after. Programmes cover whichever stretch
 * they like, so each Telling is classified by the phase it OPENS on and the
 * phase it REACHES, and the watch order is sorted by those rather than by air
 * date.
 *
 * Deterministic and offline: a keyword heuristic over the title and the
 * published synopsis. It is the fallback an AI pass would later refine, so it
 * errs on the side of claiming LESS — a question is not a chapter ("will he
 * finally face justice?" does not reach the verdict), and background clauses
 * like "the murder case" do not mark a telling as covering the crime.
 *
 * Pure: no I/O. Every rule is pinned by tests against the real seed synopses.
 */

export const PHASES = ["crime", "trail", "accused", "trial", "verdict", "after"] as const;
export type Phase = (typeof PHASES)[number];

export const PHASE_TITLES: Record<Phase, string> = {
  crime: "The Crime",
  trail: "The Trail",
  accused: "The Accused",
  trial: "The Trial",
  verdict: "The Verdict",
  after: "After",
};

const NUMERALS = ["I", "II", "III", "IV", "V", "VI"] as const;

export const phaseIndex = (p: Phase): number => PHASES.indexOf(p);
export const numeral = (p: Phase): string => NUMERALS[phaseIndex(p)];

/** "Ch. II–IV", or "Ch. III" when a telling sits in one chapter. */
export function chapterSpan(opens: Phase, reaches: Phase): string {
  return opens === reaches ? `Ch. ${numeral(opens)}` : `Ch. ${numeral(opens)}–${numeral(reaches)}`;
}

/**
 * Phase evidence. Order inside each list does not matter; the classifier
 * records every phase with at least one hit.
 *
 * Deliberately excluded, with the synopsis that taught us:
 * - bare "murder" before case/trial/charge — "the murder case that captivated
 *   the country" is background, not a telling of the crime.
 * - "faked his death" — Nicholas Rossi's death was the con, not a crime scene.
 * - "justice" — "will he finally face justice?" and "waited two decades for
 *   justice" both precede any trial.
 */
const RULES: Record<Phase, Array<RegExp>> = {
  crime: [
    /\bmurder(?:s|ed)?\b(?!\s+(?:case|trial|charges?|conviction|investigation))/i,
    /\b(?:killed|kills|kill|killing|killings|slain|homicides?)\b/i,
    /\b(?:stabbed|strangled|shot|shoots|shooting|fatally)\b/i,
    /\b(?:vanish(?:es|ed)?|goes missing|went missing|disappear(?:s|ed|ance)?)\b/i,
    /\b(?:dead|dies|died|body|bodies)\b/i,
    /(?<!faked (?:his|her|their) )\bdeaths?\b/i,
    /\b(?:poison(?:ed|ing)?|house fire|home invasion)\b/i,
    /\bthe crime\b/i,
  ],
  trail: [
    /\b(?:investigat\w*|detectives?|clues?|evidence|leads?|forensic|surveillance|DNA)\b/i,
    /\b(?:suspects|cold case|closed in|uncover\w*|solve[sd]?|track(?:s|ed|ing)?)\b/i,
    /\b(?:search(?:es|ing)? for|hunt|manhunt|race against)\b/i,
  ],
  accused: [
    /\b(?:charged|arrest(?:s|ed)?|accused|indicted|apprehend(?:s|ed)?|alleged(?:ly)?)\b/i,
    /\b(?:unmask(?:s|ed)?|identified)\b/i,
    /\b(?:fugitive|most wanted)\b/i,
    /\ba (?:\w+ )?suspect\b/i,
  ],
  trial: [
    /\b(?:trials?|retrial|jury|jurors|testif\w+|courtroom|prosecut\w+|mistrial)\b/i,
    /\bdefen[cs]e attorney\b/i,
  ],
  verdict: [
    /\b(?:verdict|convict(?:ed|ion)|guilty|acquit\w*|plea|pleaded|pleads)\b/i,
    /\bsentenc(?:ed|ing)\b/i,
    /\blearns? (?:his|her|their) fate\b/i,
  ],
  after: [
    /\b(?:from prison|jailhouse|behind bars|parole|appeals?|resentenc\w*|exonerat\w*)\b/i,
    /\b(?:freedom|released from)\b/i,
    /\bbreaks? (?:his|her|their) silence\b/i,
    /\bspeaks? out\b/i,
    /\breignit\w*\b/i,
  ],
};

/** Phases a question is allowed to establish: asking is not telling. */
const QUESTION_PHASES = new Set<Phase>(["crime", "trail"]);

export interface TellingText {
  title: string;
  overview: string | null;
}

export interface Classification {
  opens: Phase;
  reaches: Phase;
  /** Every phase with evidence, in story order. */
  phases: Array<Phase>;
  /** The first synopsis clause that evidenced each phase — the chapter's
   *  narration until an editor or an AI pass writes a better one. */
  evidence: Partial<Record<Phase, string>>;
}

/**
 * Split into clauses, keeping the terminator so questions are visible. A
 * semicolon ends a clause: "a fugitive who faked his death; will he face
 * justice?" asserts the first half and only asks the second.
 */
function sentences(text: string): Array<string> {
  return text.match(/[^.!?;]+[.!?;]*/g)?.map((s) => s.trim()) ?? [];
}

export function classifyTelling({ title, overview }: TellingText): Classification {
  const found = new Set<Phase>();
  const evidence: Partial<Record<Phase, string>> = {};
  const fromOverview = new Set(sentences(overview ?? ""));
  for (const s of sentences(`${title}. ${overview ?? ""}`)) {
    const isQuestion = s.endsWith("?");
    for (const phase of PHASES) {
      if (isQuestion && !QUESTION_PHASES.has(phase)) continue;
      if (!RULES[phase].some((re) => re.test(s))) continue;
      found.add(phase);
      // Narrate from the synopsis, not the episode title.
      if (!evidence[phase] && fromOverview.has(s)) evidence[phase] = s;
    }
  }
  const phases = PHASES.filter((p) => found.has(p));
  // Nothing recognisable: every story starts with what happened, so claim
  // only that.
  if (phases.length === 0) return { opens: "crime", reaches: "crime", phases: [], evidence };
  return { opens: phases[0], reaches: phases[phases.length - 1], phases, evidence };
}

/** Whether a telling's span includes `phase`. */
export const covers = (t: { opens: Phase; reaches: Phase }, phase: Phase): boolean =>
  phaseIndex(t.opens) <= phaseIndex(phase) && phaseIndex(phase) <= phaseIndex(t.reaches);

export interface Ordered {
  mediaId: string;
  opens: Phase;
  reaches: Phase;
  /** YYYY-MM-DD, or null. */
  releasedAt: string | null;
  /** A docuseries binge-drops every episode on one date; these keep its order. */
  seasonNumber?: number | null;
  episodeNumber?: number | null;
}

/**
 * The watch order: by how far each telling reaches, then where it opens, then
 * air date. A telling that stops earlier in the story goes first even if it
 * aired later — which is the whole point. Undated tellings sort last within
 * their place; the media id breaks any remaining tie so the order is stable.
 */
export function watchOrder<T extends Ordered>(tellings: Array<T>): Array<T> {
  return [...tellings].sort(
    (a, b) =>
      phaseIndex(a.reaches) - phaseIndex(b.reaches) ||
      phaseIndex(a.opens) - phaseIndex(b.opens) ||
      compareDates(a.releasedAt, b.releasedAt) ||
      compareEpisodes(a, b) ||
      a.mediaId.localeCompare(b.mediaId),
  );
}

const compareEpisodes = (a: Ordered, b: Ordered) =>
  (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0) || (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0);

function compareDates(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

/** Air order, oldest first, for showing story order against it. */
export function airOrder<T extends Ordered>(tellings: Array<T>): Array<T> {
  return [...tellings].sort(
    (a, b) =>
      compareDates(a.releasedAt, b.releasedAt) ||
      compareEpisodes(a, b) ||
      a.mediaId.localeCompare(b.mediaId),
  );
}

/** An ending exists once any telling reaches the verdict or beyond. */
export const isEnded = (tellings: Array<{ reaches: Phase }>): boolean =>
  tellings.some((t) => phaseIndex(t.reaches) >= phaseIndex("verdict"));

/**
 * The chapters a Story shows: always the crime through the verdict — the arc
 * every case has, told or not — plus "after" only if someone told it. An
 * untold verdict is a finding ("no programme has told the ending"); an untold
 * aftermath is just the default.
 */
export function storyPhases(tellings: Array<{ opens: Phase; reaches: Phase }>): Array<Phase> {
  const told = tellings.some((t) => covers(t, "after"));
  return told ? [...PHASES] : PHASES.filter((p) => p !== "after");
}
