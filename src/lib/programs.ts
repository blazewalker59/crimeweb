/**
 * A colour per program, for the Broadcast look (others ignore it).
 * Evocative of each show's on-air palette, not a copy of any logo. Every
 * pair is ≥ 4.5:1 (text on fill) so a chip reads at 11px.
 */
export interface ProgramColour {
  bg: string;
  fg: string;
}

const KNOWN: Array<[RegExp, ProgramColour]> = [
  [/^dateline/i, { bg: "#1d4ed8", fg: "#ffffff" }], // network blue
  [/^20\/20/, { bg: "#172554", fg: "#fbbf24" }], // navy and gold
  [/^48 hours/i, { bg: "#b91c1c", fg: "#ffffff" }], // red
  [/^snapped/i, { bg: "#9d174d", fg: "#ffffff" }], // magenta
  [/^the first 48/i, { bg: "#9a3412", fg: "#ffffff" }], // burnt orange
  [/^forensic files/i, { bg: "#0f766e", fg: "#ffffff" }], // lab teal
  [/^cold (case|justice)/i, { bg: "#1e40af", fg: "#e0f2fe" }], // cold blue
  [/^american (greed|justice)/i, { bg: "#14532d", fg: "#ffffff" }], // money green
];

/** Muted fills for everything else, chosen by a stable hash of the name. */
const PALETTE: Array<ProgramColour> = [
  { bg: "#374151", fg: "#ffffff" },
  { bg: "#4c1d95", fg: "#ffffff" },
  { bg: "#155e75", fg: "#ffffff" },
  { bg: "#713f12", fg: "#ffffff" },
  { bg: "#3f6212", fg: "#ffffff" },
  { bg: "#831843", fg: "#ffffff" },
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
  for (const [re, c] of KNOWN) if (re.test(name)) return c;
  return PALETTE[hash(name) % PALETTE.length];
}
