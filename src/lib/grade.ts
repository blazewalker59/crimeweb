/**
 * Colour grades for title cards and letterbox heroes. There are no posters
 * for most Stories, so each gets a stable grade from its id instead — the same
 * Story always looks the same, everywhere it appears.
 */
const GRADES: Array<readonly [string, string]> = [
  ["#2c4656", "#0c151a"],
  ["#6b4515", "#170e05"],
  ["#3a4760", "#0d1018"],
  ["#4a2c52", "#120a14"],
  ["#24493a", "#0b1712"],
  ["#5e2433", "#16080c"],
  ["#6a3412", "#170904"],
  ["#3f4f3a", "#0e120c"],
  ["#2f4d4c", "#0a1212"],
  ["#46365a", "#0f0b14"],
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function gradeFor(id: string): { a: string; b: string } {
  const [a, b] = GRADES[hash(id) % GRADES.length];
  return { a, b };
}

/** The letterbox background for a Story. */
export function letterboxGrade(id: string): string {
  const { a, b } = gradeFor(id);
  return `radial-gradient(ellipse at 78% 25%, ${a} 0%, ${b} 50%, #040607 100%)`;
}

/** A short year for a card's ghost numeral: 1996, or ’25 for a recent airing. */
export function ghostYear(occurredYear: number | null, latestAt: string | null): string {
  if (occurredYear) return String(occurredYear);
  return latestAt ? `’${latestAt.slice(2, 4)}` : "";
}
