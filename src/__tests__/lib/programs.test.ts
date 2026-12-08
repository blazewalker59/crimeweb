import { describe, expect, it } from "vitest";
import {
  FALLBACK_PALETTE,
  FILM_COLOUR,
  PROGRAM_COLOURS,
  contrastRatio,
  programColour,
} from "@/lib/programs";
import { CURATED_SHOWS } from "@/server/ingest/catalogue";

/** The programs Latest lists: curated, one case per episode (ADR-0009). */
const latestPrograms = CURATED_SHOWS.filter((s) => s.caseScope === "episode").map((s) => s.name);

describe("program colours", () => {
  it("gives every program in Latest its own listed colour", () => {
    const missing = latestPrograms.filter((name) => !(name in PROGRAM_COLOURS));
    expect(missing).toEqual([]);
  });

  it("keeps every chip AA: text on fill at least 4.5:1", () => {
    const all = [...Object.entries(PROGRAM_COLOURS), ["Film", FILM_COLOUR] as const];
    for (const [i, c] of FALLBACK_PALETTE.entries()) all.push([`fallback ${i}`, c]);
    const failing = all
      .map(([name, c]) => [name, Number(contrastRatio(c.bg, c.fg).toFixed(2))] as const)
      .filter(([, ratio]) => ratio < 4.5);
    expect(failing).toEqual([]);
  });

  it("falls back to a stable palette colour for unknown programs", () => {
    const c = programColour("Making a Murderer");
    expect(FALLBACK_PALETTE).toContain(c);
    expect(programColour("Making a Murderer")).toBe(c);
    expect(programColour("Dateline")).toEqual(PROGRAM_COLOURS.Dateline);
    expect(programColour("Film")).toBe(FILM_COLOUR);
  });

  it("measures contrast the WCAG way", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
  });
});
