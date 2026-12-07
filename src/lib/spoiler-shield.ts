/**
 * The spoiler shield (ADR-0006).
 *
 * A reader's PLACE in a Story is the furthest phase any telling they have
 * watched reaches — never less than the first chapter, since knowing a crime
 * happened is the premise, not a spoiler. With the shield up, anything past
 * that place is sealed:
 *
 * - chapter names past the place;
 * - in tellings that reach past it: outcome terms ("guilty plea",
 *   "convicted") and the names of perpetrators and suspects the story title
 *   does not already give away.
 *
 * Redaction happens on the SERVER. A sealed segment carries only its length,
 * so the words never reach the page — screen readers, copy-paste and view
 * source cannot leak what the shield is holding. With the shield down the
 * same segments come back marked `revealed`, so the page can show what the
 * shield would have hidden.
 */
import { phaseIndex } from "./chapters";
import type { Phase } from "./chapters";

export type Segment = { text: string } | { sealed: number } | { revealed: string };
export type Redacted = Array<Segment>;

export type ShieldMode = "seal" | "reveal";

/**
 * Words that give the ending away. Longest alternatives first so "guilty
 * plea" is sealed as one phrase rather than leaving "plea" behind.
 */
const OUTCOME_TERMS: Array<string> = [
  "pleaded not guilty",
  "pleaded guilty",
  "pleads guilty",
  "plead guilty",
  "pled guilty",
  "pleaded no contest",
  "no contest",
  "guilty plea",
  "plea deal",
  "plea agreement",
  "plea bargain",
  "found not guilty",
  "found guilty",
  "not guilty",
  "guilty",
  "convicted",
  "convictions",
  "conviction",
  "acquitted",
  "acquittal",
  "sentenced to life",
  "sentenced to death",
  "sentenced",
  "life in prison",
  "life without parole",
  "death penalty",
  "death row",
  "exonerated",
  "overturned",
  "mistrial",
  "hung jury",
  // A retrial says the first trial did not end in a verdict.
  "retrials",
  "retrial",
  "new trial",
  "wrongful conviction",
  "wrongfully convicted",
  "exoneration",
  "life sentence",
  "death sentence",
  "set free",
  "freed",
  "released from prison",
];

export interface Person {
  name: string;
  role: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The names the shield protects: perpetrators and suspects whose name the
 * story's own title does not contain. Each person contributes their full name
 * and every name part of three letters or more ("Karen Read" → "Karen Read",
 * "Karen", "Read"), because synopses rarely repeat a full name twice.
 *
 * A person counts as named by the title if any of their name parts appears in
 * it — "Menendez killings" already says who is involved.
 */
export function protectedNames(people: Array<Person>, storyTitle: string): Array<string> {
  const title = storyTitle.toLowerCase();
  const out = new Set<string>();
  for (const p of people) {
    if (p.role !== "perpetrator" && p.role !== "suspect") continue;
    const parts = p.name.split(/\s+/).filter((w) => w.length >= 3);
    if (parts.some((w) => title.includes(w.toLowerCase()))) continue;
    out.add(p.name);
    for (const w of parts) out.add(w);
  }
  return [...out];
}

/** Names whose whole identity the title already reveals are not protected. */
export function isProtectedPerson(p: Person, storyTitle: string): boolean {
  return protectedNames([p], storyTitle).length > 0;
}

/** Text with no sealed parts. */
export const plain = (text: string): Redacted => (text ? [{ text }] : []);

/**
 * Split `text` into plain and sealed segments.
 *
 * Outcome terms match case-insensitively; names match case-SENSITIVELY on
 * word boundaries, so "Read" the surname is sealed but "read" the verb is not.
 * A possessive ("Kohberger's") is sealed with the name.
 */
export function redact(text: string, names: Array<string>, mode: ShieldMode): Redacted {
  if (!text) return [];
  const outcome = new RegExp(`\\b(?:${OUTCOME_TERMS.map(escape).join("|")})\\b`, "gi");
  const byLength = [...names].sort((a, b) => b.length - a.length).map(escape);
  const named = byLength.length
    ? new RegExp(`(?<![\\p{L}])(?:${byLength.join("|")})(?:['’]s)?(?![\\p{L}])`, "gu")
    : null;

  const ranges: Array<[number, number]> = [];
  for (const re of named ? [outcome, named] : [outcome]) {
    for (const m of text.matchAll(re)) ranges.push([m.index, m.index + m[0].length]);
  }
  if (ranges.length === 0) return [{ text }];

  // Merge overlapping or touching ranges into one seal.
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }

  const out: Redacted = [];
  let at = 0;
  for (const [start, end] of merged) {
    if (start > at) out.push({ text: text.slice(at, start) });
    const hidden = text.slice(start, end);
    out.push(mode === "seal" ? { sealed: hidden.length } : { revealed: hidden });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** A whole string sealed (a chapter name) or marked as revealed. */
export function sealWhole(text: string, mode: ShieldMode): Redacted {
  return mode === "seal" ? [{ sealed: text.length }] : [{ revealed: text }];
}

/** Plain text of a redaction, with seals as a block glyph — for titles/alt. */
export function toPlainText(r: Redacted): string {
  return r
    .map((s) => ("text" in s ? s.text : "revealed" in s ? s.revealed : "█".repeat(3)))
    .join("");
}

export const sealedCount = (r: Redacted): number => r.filter((s) => "sealed" in s).length;

/**
 * The reader's place: the furthest phase their watched tellings reach, never
 * before the first chapter.
 */
export function readerPlace(watchedReaches: Array<Phase>): number {
  return Math.max(0, ...watchedReaches.map(phaseIndex));
}

/** Whether something reaching `phase` lies past the reader's place. */
export const isPastPlace = (phase: Phase, place: number): boolean => phaseIndex(phase) > place;
