/**
 * The curated catalogue — CrimeWeb's hand-maintained floor of Sources.
 *
 * Discovery provides breadth; this list guarantees depth on the programming
 * the product cares most about, regardless of what TMDb's volunteer metadata
 * says this week (docs/research/tmdb-discovery-surface.md). Pure data, no I/O,
 * so the ingest pipeline, the dry-run script and the unit tests share it.
 *
 * Every id was verified against its live TMDb page (title, year, network,
 * type, genres, season/episode counts) — see docs/research/curated-catalogue.md
 * for the method and docs/research/curated-catalogue.verified.json for the
 * recorded evidence. Add entries the same way: verify, record, bump the version.
 *
 * ## Versions
 * - v1 — the five v1 network shows (Dateline, 20/20, 48 Hours, Snapped, The
 *   First 48), refreshed over a 730-day window.
 * - v2 (2026-12-06) — episodic true crime staples, Dateline/Snapped/48 Hours
 *   spin-offs, single-case docuseries and documentary films. ADR-0005.
 */

export const CATALOGUE_VERSION = 2;

/**
 * How a Source's Media Items map onto Cases (ADR-0005).
 *
 * - `episode` — each item is its own Case candidate: Dateline, Forensic Files,
 *   anthology docuseries such as Death in the Dorms, and the films bucket.
 * - `season` — one Case per season: anthologies whose seasons each follow one
 *   case (Wild Crime).
 * - `series` — one Case across every episode: Making a Murderer, The Jinx.
 */
export type CaseScope = "episode" | "season" | "series";

export type SourceKind = "network" | "streamer";

/**
 * How far back the first walk of a Source reaches. `"all"` takes the whole
 * back catalogue; a number is a window in days, matched against air date.
 * Series- and season-scope Sources always take everything: a docuseries is
 * one Story, and half of it is no use.
 */
export type Backfill = "all" | number;

export interface CuratedShow {
  tmdbId: number;
  /** TMDb's title, as verified. Also the Source's display name. */
  name: string;
  /** Year of first air, as verified — part of the identity check. */
  firstAired: number;
  /** Original network(s), for humans; not used by ingest. */
  network: string;
  kind: SourceKind;
  caseScope: CaseScope;
  backfill: Backfill;
  /** Catalogue version that added (or last changed) the entry. */
  since: number;
}

export interface CuratedFilm {
  tmdbId: number;
  title: string;
  year: number;
  since: number;
}

/** The v1 window, kept for the original five: their back catalogues run to
 *  decades and arrive through the one-off import instead. */
export const DEFAULT_WINDOW_DAYS = 730;

const episodic = (
  tmdbId: number,
  name: string,
  firstAired: number,
  network: string,
  backfill: Backfill,
  since = 2,
  kind: SourceKind = "network",
): CuratedShow => ({
  tmdbId,
  name,
  firstAired,
  network,
  kind,
  caseScope: "episode",
  backfill,
  since,
});

const docuseries = (
  tmdbId: number,
  name: string,
  firstAired: number,
  network: string,
  kind: SourceKind = "streamer",
): CuratedShow => ({
  tmdbId,
  name,
  firstAired,
  network,
  kind,
  caseScope: "series",
  backfill: "all",
  since: 2,
});

export const CURATED_SHOWS: ReadonlyArray<CuratedShow> = [
  // ── v1: the original five ───────────────────────────────────────────────
  episodic(78, "Dateline", 1992, "NBC", DEFAULT_WINDOW_DAYS, 1),
  episodic(2035, "20/20", 1978, "ABC", DEFAULT_WINDOW_DAYS, 1),
  episodic(3719, "48 Hours", 1988, "CBS", DEFAULT_WINDOW_DAYS, 1),
  episodic(10184, "Snapped", 2004, "Oxygen", DEFAULT_WINDOW_DAYS, 1),
  episodic(5146, "The First 48", 2004, "A&E", DEFAULT_WINDOW_DAYS, 1),

  // ── v2: franchise spin-offs ─────────────────────────────────────────────
  // Re-reported or updated cases from the flagship newsrooms: the densest
  // source of second Tellings for Cases those flagships already cover.
  episodic(74284, "Dateline: Secrets Uncovered", 2017, "Oxygen", DEFAULT_WINDOW_DAYS),
  episodic(206593, "Dateline: Unforgettable", 2021, "Oxygen", "all"),
  episodic(91932, "Snapped: Killer Couples", 2013, "Oxygen", DEFAULT_WINDOW_DAYS),
  episodic(291944, "48 Hours: NCIS", 2017, "CBS", "all"),

  // ── v2: episodic true crime staples (one case per episode) ──────────────
  // Back catalogues taken whole where the show is ended or mid-sized; the
  // long-running ID shows keep the 730-day window to bound the first drain.
  episodic(11105, "Forensic Files", 1996, "TLC / truTV / Court TV", "all"),
  episodic(99751, "Forensic Files II", 2020, "HLN / Investigation Discovery", "all"),
  episodic(13042, "American Justice", 1992, "A&E", "all"),
  episodic(12258, "Cold Case Files", 1999, "A&E", "all"),
  episodic(10899, "City Confidential", 1998, "A&E", "all"),
  episodic(102287, "Accused: Guilty or Innocent?", 2020, "A&E", "all"),
  episodic(660, "The FBI Files", 1998, "Discovery", "all"),
  episodic(21572, "American Greed", 2007, "CNBC", "all"),
  episodic(58818, "Cold Justice", 2013, "TNT / Oxygen", "all"),
  episodic(62168, "Homicide Hunter: Lt Joe Kenda", 2011, "Investigation Discovery", "all"),
  episodic(70582, "Murder Comes To Town", 2014, "Investigation Discovery", "all"),
  episodic(26728, "Disappeared", 2010, "Investigation Discovery", "all"),
  episodic(76458, "People Magazine Investigates", 2016, "Investigation Discovery", "all"),
  episodic(87569, "Very Scary People", 2019, "HLN / Investigation Discovery", "all"),
  episodic(70249, "Evil Lives Here", 2016, "Investigation Discovery", DEFAULT_WINDOW_DAYS),
  episodic(73320, "American Monster", 2016, "Investigation Discovery", DEFAULT_WINDOW_DAYS),
  episodic(66512, "Killer Women with Piers Morgan", 2016, "ITV1", "all"),

  // ── v2: streaming anthologies (one case per episode) ────────────────────
  // Death in the Dorms is typed Miniseries on TMDb but tells a different case
  // every episode — the reason discovery cannot infer scope from type alone.
  episodic(105177, "Unsolved Mysteries", 2020, "Netflix", "all", 2, "streamer"),
  episodic(73792, "The Confession Tapes", 2017, "Netflix", "all", 2, "streamer"),
  episodic(156595, "Worst Roommate Ever", 2022, "Netflix", "all", 2, "streamer"),
  episodic(206816, "Death in the Dorms", 2023, "Hulu", "all", 2, "streamer"),

  // ── v2: one case per season ─────────────────────────────────────────────
  {
    tmdbId: 135134,
    name: "Wild Crime",
    firstAired: 2021,
    network: "Hulu",
    kind: "streamer",
    caseScope: "season",
    backfill: "all",
    since: 2,
  },

  // ── v2: single-case docuseries (one case across every episode) ──────────
  docuseries(64439, "Making a Murderer", 2015, "Netflix"),
  docuseries(26101, "The Keepers", 2017, "Netflix"),
  docuseries(61929, "The Jinx", 2015, "HBO", "network"),
  docuseries(21421, "The Staircase", 2004, "SundanceTV / Canal+ / Netflix"),
  docuseries(96129, "Don't F**k with Cats: Hunting an Internet Killer", 2019, "Netflix"),
  docuseries(114705, "Night Stalker: The Hunt for a Serial Killer", 2021, "Netflix"),
  docuseries(119337, "Murder Among the Mormons", 2021, "Netflix"),
  docuseries(242845, "American Nightmare", 2024, "Netflix"),
  docuseries(218530, "Murdaugh Murders: A Southern Scandal", 2023, "Netflix"),
  docuseries(212751, "Low Country: The Murdaugh Dynasty", 2022, "HBO Max"),
  docuseries(206492, "I Just Killed My Dad", 2022, "Netflix"),
  docuseries(274820, "Cold Case: Who Killed JonBenét Ramsey", 2024, "Netflix"),
  docuseries(283197, "American Murder: Gabby Petito", 2025, "Netflix"),
  docuseries(261034, "American Murder: Laci Peterson", 2024, "Netflix"),
  docuseries(208720, "Sins of Our Mother", 2022, "Netflix"),
  docuseries(
    285338,
    "A Body in the Snow - The Trial of Karen Read",
    2025,
    "Investigation Discovery",
    "network",
  ),
  docuseries(214862, "Casey Anthony: Where the Truth Lies", 2022, "Peacock"),
  docuseries(121718, "John Wayne Gacy: Devil in Disguise", 2021, "Peacock"),
  docuseries(96213, "McMillion$", 2020, "HBO", "network"),
  docuseries(86598, "The Case Against Adnan Syed", 2019, "HBO", "network"),
  docuseries(103023, "I'll Be Gone in the Dark", 2020, "HBO", "network"),
  docuseries(112111, "Murder on Middle Beach", 2020, "HBO", "network"),
  docuseries(203282, "Mind Over Murder", 2022, "HBO", "network"),
  docuseries(
    229166,
    "Last Call: When a Serial Killer Stalked Queer New York",
    2023,
    "HBO",
    "network",
  ),
  docuseries(139086, "The Murders at Starved Rock", 2021, "HBO", "network"),
  docuseries(49920, "The Vow", 2020, "HBO", "network"),
  docuseries(87600, "The Disappearance of Madeleine McCann", 2019, "Netflix"),
  docuseries(95637, "Who Killed Little Gregory?", 2019, "Netflix"),
  docuseries(195420, "Captive Audience: A Real American Horror Story", 2022, "Hulu"),
  docuseries(222314, "American Manhunt: The Boston Marathon Bombing", 2023, "Netflix"),
  docuseries(282405, "American Manhunt: O.J. Simpson", 2025, "Netflix"),
  docuseries(116989, "Crime Scene: The Vanishing at the Cecil Hotel", 2021, "Netflix"),
  docuseries(79126, "Evil Genius", 2018, "Netflix"),
  docuseries(202880, "Keep Sweet: Pray and Obey", 2022, "Netflix"),
  docuseries(85833, "Conversations with a Killer: The Ted Bundy Tapes", 2019, "Netflix"),
  docuseries(197248, "Conversations with a Killer: The John Wayne Gacy Tapes", 2022, "Netflix"),
  docuseries(209167, "Conversations with a Killer: The Jeffrey Dahmer Tapes", 2022, "Netflix"),
  docuseries(294611, "Conversations with a Killer: The Son of Sam Tapes", 2025, "Netflix"),
];

/** Documentary films — one film, one Case. They hang off the films bucket. */
export const CURATED_FILMS: ReadonlyArray<CuratedFilm> = [
  { tmdbId: 1360610, title: "The Menendez Brothers", year: 2024, since: 2 },
  { tmdbId: 494460, title: "Truth and Lies: The Menendez Brothers", year: 2017, since: 2 },
  { tmdbId: 1032596, title: "Suburban Nightmare: The Menendez Brothers", year: 2022, since: 2 },
  { tmdbId: 743601, title: "American Murder: The Family Next Door", year: 2020, since: 2 },
  { tmdbId: 923632, title: "The Tinder Swindler", year: 2022, since: 2 },
  { tmdbId: 470401, title: "Abducted in Plain Sight", year: 2017, since: 2 },
  { tmdbId: 411009, title: "Amanda Knox", year: 2016, since: 2 },
  { tmdbId: 1261924, title: "What Jennifer Did", year: 2024, since: 2 },
  { tmdbId: 988046, title: "Girl in the Picture", year: 2022, since: 2 },
  { tmdbId: 1229958, title: "Lover, Stalker, Killer", year: 2024, since: 2 },
  { tmdbId: 1517772, title: "Unknown Number: The High School Catfish", year: 2025, since: 2 },
  { tmdbId: 1400782, title: "The Perfect Neighbor", year: 2025, since: 2 },
  { tmdbId: 84287, title: "The Imposter", year: 2012, since: 2 },
  { tmdbId: 14285, title: "The Thin Blue Line", year: 1988, since: 2 },
  {
    tmdbId: 17204,
    title: "Paradise Lost: The Child Murders at Robin Hood Hills",
    year: 1996,
    since: 2,
  },
  {
    tmdbId: 15584,
    title: "Dear Zachary: A Letter to a Son About His Father",
    year: 2008,
    since: 2,
  },
  { tmdbId: 2260, title: "Capturing the Friedmans", year: 2003, since: 2 },
];

/**
 * The films bucket. Films need a Source to hang from, and a per-film Source
 * would flood the source filter with one-item entries. Its tmdb_id is a
 * sentinel: TMDb movie and TV ids share a number space, so no real id fits.
 */
export const FILMS_SOURCE = {
  id: "src_films",
  tmdbId: -1,
  name: "Documentary films",
  kind: "streamer" as const,
};

/** Stable Source id for a TMDb TV id. */
export const sourceIdFor = (tmdbId: number) => `src_${tmdbId}`;

export function curatedShow(tmdbId: number): CuratedShow | undefined {
  return CURATED_SHOWS.find((s) => s.tmdbId === tmdbId);
}
