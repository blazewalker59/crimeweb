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
 * - "prosecutors" — "generations served as top prosecutors" (Murdaugh) is a
 *   family's profession, not a trial. Only "prosecuted" counts.
 * - bare "plea"/"pleads" — "pleading for leads" and "a mother pleads for
 *   answers" are not courtroom pleas. Only a plea of guilty, no contest or a
 *   plea deal reaches the verdict; a plea of NOT guilty is an arraignment.
 * - bare "appeal" — "police appeal for witnesses" is the trail, not the
 *   aftermath. Only a legal appeal (of a conviction, to a court) counts.
 * - "grand jury" — an indictment, so the accused, not the trial.
 */
const GUILTY_PLEA = [
  /\b(?:pleads?|pleaded|pled|pleading) (?:guilty|no contest|nolo contendere)\b/i,
  /\bguilty pleas?\b/i,
  /\bplea (?:deal|agreement|bargain)s?\b/i,
  /\b(?:alford|guilty) plea\b/i,
  /\btakes? a plea\b/i,
];

const RULES: Record<Phase, Array<RegExp>> = {
  crime: [
    /\bmurder(?:s|ed)?\b(?!\s+(?:case|trial|charges?|conviction|investigation))/i,
    /\b(?:killed|kills|kill|killing|killings|slain|homicides?)\b/i,
    /\b(?:stabbed|strangled|shot|shoots|shooting|fatally)\b/i,
    /\b(?:vanish(?:es|ed)?|goes missing|went missing|disappear(?:s|ed|ance)?)\b/i,
    /\b(?:dead(?! end)|dies|died|body(?!\s*cam)|bodies)\b/i,
    /(?<!faked (?:his|her|their) )\bdeaths?\b/i,
    /\b(?:poison(?:ed|ing)?|house fire|home invasion)\b/i,
    /\bthe crime\b/i,
  ],
  trail: [
    /\b(?:investigat\w*|detectives?|clues?|evidence|leads?(?!\s+to\b)|forensic|surveillance|DNA)\b/i,
    /\b(?:suspects|cold case|closed in|uncover\w*|solve[sd]?|track(?:s|ed|ing)?)\b/i,
    /\b(?:search(?:es|ing)? for|hunt|manhunt|race against)\b/i,
    // Cold-case reopenings: the trail picks up again, years on.
    // Not bare "reopens": "when the school reopens" (Birchmore) is not a case.
    /\breopen(?:s|ed|ing)? (?:the |her |his |their |a )?(?:cold )?(?:case|investigation|inquiry)\b/i,
    /\b(?:case|investigation) (?:is |was |gets )?reopened\b/i,
    /\b(?:re-?examin\w*|re-?investigat\w*|genetic genealogy|breakthrough)\b/i,
    /\b(?:goes|went|gone|turned) cold\b/i,
    /\bpolice appeal\b|\bappeals? (?:to the public|for (?:help|information|witnesses|tips))\b/i,
  ],
  accused: [
    /\b(?:charged|arrest(?:s|ed)?|accused|indicted|indictment|arraign\w*|apprehend(?:s|ed)?|alleged(?:ly)?)\b/i,
    /\b(?:unmask(?:s|ed)?|identified)\b/i,
    /\b(?:fugitive|most wanted)\b/i,
    /\ba (?:\w+ )?suspect\b/i,
    /\bgrand jury\b/i,
    /\b(?:pleads?|pleaded|pled|enters? a plea of) not guilty\b/i,
    // Someone protesting innocence has been accused of something.
    /\binnocen(?:t|ce)\b/i,
  ],
  trial: [
    /\b(?:trials?(?! (?:and error|run))|retrial|jurors|testif\w+|courtroom|prosecuted|mistrial)\b/i,
    /(?<!grand )\bjury\b/i,
    /\bdefen[cs]e attorney\b/i,
  ],
  verdict: [
    // "Will stop at nothing to avoid conviction" (Tonica Jenkins) is not one.
    /(?<!(?:avoid|escape|evade|evading|avoiding) )\b(?:verdict|convict(?:ed|ions?)|acquit\w*)\b/i,
    /(?<!(?:plead|pleads|pleaded|pled|of) not )\bguilty\b/i,
    ...GUILTY_PLEA,
    /\bsentenc(?:ed|ing)\b/i,
    /\b(?:death|life|prison) sentence\b/i,
    /\blearns? (?:his|her|their) fate\b/i,
  ],
  after: [
    /\b(?:from prison|jailhouse|behind bars|parole|resentenc\w*|exonerat\w*)\b/i,
    /\b(?:freedom|released from|walk(?:s|ed)? free|set free)\b/i,
    /\bserving (?:a |an |his |her |their )?(?:life |\d+-year )?(?:sentence|term)\b/i,
    // A legal appeal, not a plea for help.
    /\b(?:on appeal|appeals? court|court of appeals?|appellate)\b/i,
    /\bappeal(?:s|ed|ing)? (?:(?:his|her|their|the) )?(?:conviction|verdict|sentence|ruling|case)\b/i,
    /\b(?:conviction|verdict|sentence)s? (?:(?:is|was|were|are|being) )?(?:overturned|vacated|reversed|thrown out|upheld)\b/i,
    /\bwrong(?:ful)?(?:ly)? convict\w*\b/i,
    /\b(?:overturn(?:s|ed|ing)?|vacate[sd]?) (?:the |his |her |their )?(?:conviction|verdict|sentence)s?\b/i,
    // "Brendan Dassey's appeal reaches the federal courts."
    /(?:\b(?:his|her|their)|['’]s) appeals?\b(?!\s+(?:for|to)\b)/i,
    /\b(?:habeas|post-?conviction|clemency|pardon(?:ed)?)\b/i,
    /\binnocence project\b/i,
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
  /**
   * Phases inside the span the telling passes over without telling — today
   * only the trial, when a guilty plea ends the story with no trial at all.
   * `covers()` excludes them, so a plea never counts as telling a trial.
   */
  skips: Array<Phase>;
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
  let pleaded = false;
  const fromOverview = new Set(sentences(overview ?? ""));
  for (const s of sentences(`${title}. ${overview ?? ""}`)) {
    const isQuestion = s.endsWith("?");
    for (const phase of PHASES) {
      if (isQuestion && !QUESTION_PHASES.has(phase)) continue;
      if (!RULES[phase].some((re) => re.test(s))) continue;
      found.add(phase);
      if (phase === "verdict" && GUILTY_PLEA.some((re) => re.test(s))) pleaded = true;
      // Narrate from the synopsis, not the episode title.
      if (!evidence[phase] && fromOverview.has(s)) evidence[phase] = s;
    }
  }
  const phases = PHASES.filter((p) => found.has(p));
  // Nothing recognisable: every story starts with what happened, so claim
  // only that.
  if (phases.length === 0)
    return { opens: "crime", reaches: "crime", phases: [], evidence, skips: [] };
  const opens = phases[0];
  const reaches = phases[phases.length - 1];
  // A guilty plea with no word of a trial: the story went from the accused
  // straight to the sentence. Claim less — the trial chapter stays untold
  // rather than being "covered" by a telling that never had one.
  const skips: Array<Phase> =
    pleaded && !found.has("trial") && phaseIndex(opens) < phaseIndex("trial") ? ["trial"] : [];
  return { opens, reaches, phases, evidence, skips };
}

/** Whether `phase` lies between a telling's opens and reaches, skipped or not. */
export const spans = (t: { opens: Phase; reaches: Phase }, phase: Phase): boolean =>
  phaseIndex(t.opens) <= phaseIndex(phase) && phaseIndex(phase) <= phaseIndex(t.reaches);

/** Whether a telling tells `phase`: inside its span and not passed over. */
export const covers = (
  t: { opens: Phase; reaches: Phase; skips?: ReadonlyArray<Phase> },
  phase: Phase,
): boolean => spans(t, phase) && !(t.skips?.includes(phase) ?? false);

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
