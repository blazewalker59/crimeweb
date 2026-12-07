import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import {
  protectedNames,
  readerPlace,
  redact,
  sealWhole,
  sealedCount,
  toPlainText,
} from "@/lib/spoiler-shield";

const idaho20 = SEED.idaho.find((t) => t.sourceName === "20/20")!;

describe("protectedNames", () => {
  it("protects a suspect the title does not name, with each name part", () => {
    expect(
      protectedNames([{ name: "Karen Read", role: "suspect" }], "Death of John O'Keefe"),
    ).toEqual(["Karen Read", "Karen", "Read"]);
  });

  it("does not protect a name the story title already gives away", () => {
    const people = [
      { name: "Lyle Menendez", role: "perpetrator" },
      { name: "Erik Menendez", role: "perpetrator" },
    ];
    expect(protectedNames(people, "Menendez killings")).toEqual([]);
    expect(
      protectedNames(
        [{ name: "Nicholas Rossi", role: "perpetrator" }],
        "Nicholas Rossi fugitive case",
      ),
    ).toEqual([]);
  });

  it("never protects victims", () => {
    expect(protectedNames([{ name: "John O'Keefe", role: "victim" }], "Untitled")).toEqual([]);
  });
});

describe("redact", () => {
  const names = protectedNames(
    [{ name: "Bryan Kohberger", role: "perpetrator" }],
    "University of Idaho killings",
  );

  it("seals outcome terms and protected names in a real synopsis", () => {
    const r = redact(idaho20.overview!, names, "seal");
    const shown = r.flatMap((s) => ("text" in s ? [s.text] : [])).join("");
    expect(shown).not.toMatch(/guilty plea/i);
    expect(shown).not.toMatch(/Kohberger/);
    expect(shown).toContain("the shocking ");
    // A sealed segment carries only its length.
    const seals = r.filter((s) => "sealed" in s);
    expect(seals.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(r)).not.toMatch(/guilty|Kohberger|Bryan/);
  });

  it("seals 'guilty plea' as one phrase, not 'guilty' and a stray 'plea'", () => {
    const r = redact("entered a guilty plea.", [], "reveal");
    expect(r).toEqual([{ text: "entered a " }, { revealed: "guilty plea" }, { text: "." }]);
  });

  it("matches names case-sensitively, so the verb 'read' survives", () => {
    const n = protectedNames([{ name: "Karen Read", role: "suspect" }], "Death of John O'Keefe");
    const r = redact("Read was charged. Investigators read the texts.", n, "reveal");
    expect(r).toEqual([
      { revealed: "Read" },
      { text: " was charged. Investigators read the texts." },
    ]);
  });

  it("seals a possessive along with the name", () => {
    const r = redact("Kohberger’s movements", names, "reveal");
    expect(r[0]).toEqual({ revealed: "Kohberger’s" });
  });

  it("merges overlapping hits into one seal", () => {
    const r = redact("Bryan Kohberger pleaded guilty", names, "seal");
    expect(r).toEqual([{ sealed: 15 }, { text: " " }, { sealed: 14 }]);
  });

  it("seals a retrial, which says the first trial never reached a verdict", () => {
    // Dateline's "Center of the Storm" (Karen Read), past a reader at the accused.
    const r = redact(
      "Andrea Canning reports on the verdict in the retrial of Karen Read in Dedham, Massachusetts.",
      [],
      "seal",
    );
    expect(toPlainText(r)).not.toContain("retrial");
    expect(toPlainText(r)).toContain("reports on the verdict in the");
  });

  it("seals plea deals and no-contest pleas", () => {
    for (const text of ["He took a plea deal.", "She pleaded no contest in May."])
      expect(sealedCount(redact(text, [], "seal"))).toBe(1);
  });

  it("leaves clean text as one plain segment", () => {
    expect(redact("Four students.", names, "seal")).toEqual([{ text: "Four students." }]);
    expect(redact("", names, "seal")).toEqual([]);
  });

  it("sealWhole and toPlainText", () => {
    expect(sealWhole("The Verdict", "seal")).toEqual([{ sealed: 11 }]);
    expect(toPlainText([{ text: "Ch. " }, { sealed: 4 }])).toBe("Ch. ███");
  });
});

describe("readerPlace", () => {
  it("is the furthest watched reach, never before the first chapter", () => {
    expect(readerPlace([])).toBe(0);
    expect(readerPlace(["trail", "accused"])).toBe(2);
  });
});
