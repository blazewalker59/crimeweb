/**
 * Every program gets its own chip colour (docs/design.md). The colours hint
 * at each show's on-air palette without copying any logo. A franchise's
 * spin-offs keep its family colour in a different shade.
 *
 * Every pair is at least 4.5:1 (text on fill), so an 11–13px chip passes
 * AA. The unit suite checks every entry, every curated program in Latest,
 * and the fallback palette.
 *
 * To add a program: add `"Exact Source name": { bg, fg }` to PROGRAM_COLOURS
 * (the name as it appears in the catalogue) and run `bun run test:unit`.
 */
export interface ProgramColour {
  bg: string;
  fg: string;
}

const W = "#ffffff";

export const PROGRAM_COLOURS: Readonly<Record<string, ProgramColour>> = {
  // The flagships.
  Dateline: { bg: "#1d4ed8", fg: W }, // network blue
  "Dateline: Secrets Uncovered": { bg: "#1e3a8a", fg: W },
  "Dateline: Unforgettable": { bg: "#2c4fa3", fg: W },
  "20/20": { bg: "#172554", fg: "#fbbf24" }, // navy and gold
  "48 Hours": { bg: "#b91c1c", fg: W }, // red
  "48 Hours: NCIS": { bg: "#7f1d1d", fg: W },
  Snapped: { bg: "#9d174d", fg: W }, // magenta
  "Snapped: Killer Couples": { bg: "#831843", fg: W },
  "The First 48": { bg: "#9a3412", fg: W }, // burnt orange

  // The episodic staples.
  "Forensic Files": { bg: "#0f766e", fg: W }, // lab teal
  "Forensic Files II": { bg: "#115e59", fg: W },
  "American Justice": { bg: "#334155", fg: W }, // courtroom slate
  "Cold Case Files": { bg: "#1e40af", fg: "#e0f2fe" }, // cold blue
  "City Confidential": { bg: "#4338ca", fg: W }, // city-at-night indigo
  "Accused: Guilty or Innocent?": { bg: "#57534e", fg: W },
  "The FBI Files": { bg: "#1f2937", fg: "#fde68a" }, // badge gold on black
  "American Greed": { bg: "#14532d", fg: W }, // money green
  "Cold Justice": { bg: "#0e7490", fg: W }, // ice
  "Homicide Hunter: Lt Joe Kenda": { bg: "#78350f", fg: W },
  "Murder Comes To Town": { bg: "#3f6212", fg: W }, // small-town green
  Disappeared: { bg: "#475569", fg: W }, // missing-poster grey
  "People Magazine Investigates": { bg: "#be123c", fg: W },
  "Very Scary People": { bg: "#581c87", fg: W },
  "Evil Lives Here": { bg: "#450a0a", fg: "#fecaca" },
  "American Monster": { bg: "#6b21a8", fg: W },
  "Killer Women with Piers Morgan": { bg: "#86198f", fg: W },

  // Streaming anthologies.
  "Unsolved Mysteries": { bg: "#0f172a", fg: "#a5f3fc" }, // the eerie cyan
  "The Confession Tapes": { bg: "#44403c", fg: W },
  "Worst Roommate Ever": { bg: "#a21caf", fg: W },
  "Death in the Dorms": { bg: "#155e75", fg: W },
};

/** "Film" on the case page: neutral, since every film is its own program. */
export const FILM_COLOUR: ProgramColour = { bg: "#3f3f46", fg: W };

/**
 * For programs not listed: docuseries, discovered shows, new catalogue
 * entries. Picked by a stable hash of the name, so a program keeps its
 * colour everywhere.
 */
export const FALLBACK_PALETTE: ReadonlyArray<ProgramColour> = [
  { bg: "#374151", fg: W },
  { bg: "#4c1d95", fg: W },
  { bg: "#155e75", fg: W },
  { bg: "#713f12", fg: W },
  { bg: "#3f6212", fg: W },
  { bg: "#831843", fg: W },
  { bg: "#1e3a8a", fg: W },
  { bg: "#7c2d12", fg: W },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function programColour(name: string): ProgramColour {
  if (name === "Film") return FILM_COLOUR;
  return PROGRAM_COLOURS[name] ?? FALLBACK_PALETTE[hash(name) % FALLBACK_PALETTE.length];
}

/** WCAG contrast ratio between two #rrggbb colours. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
