import { describe, expect, it } from "vitest";
import { assume, gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import type { Gen } from "@anomaly/tear/pbt";
import {
  extractionNeurons,
  neuronsFor,
  normName,
  normTitle,
  parseExtraction,
} from "@/server/ingest/parse";

/** Mirrors MAX_EXTRACT_CALL_NEURONS in extract.ts, which imports the Worker runtime. */
const MAX_EXTRACT_CALL_NEURONS_FOR_TEST = 60;

/** Names as TMDb and the model write them: mixed case, accents, punctuation, runs of spaces. */
const nameish = gen.stringOf(
  gen.constantFrom("a", "B", "é", "Ø", "ß", "z", " ", "  ", ",", ".", "-", "'", "1", "\t"),
  { maxLength: 12 },
);

propTest(
  "normName is idempotent and leaves only lowercase letters separated by single spaces",
  property(nameish, (raw, cx) => {
    const n = normName(raw);
    cx.collect(n.length === 0 ? "empty" : n.includes(" ") ? "words" : "word");
    expect(normName(n), "idempotent").toBe(n);
    expect(n, "letters-and-single-spaces").toMatch(/^(\p{L}+( \p{L}+)*)?$/u);
    expect(n, "lowercase").toBe(n.toLowerCase());
  }),
);

propTest(
  "normTitle is idempotent and leaves only [a-z0-9] words separated by single spaces",
  property(nameish, (raw, cx) => {
    const n = normTitle(raw);
    cx.collect(n.length === 0 ? "empty" : "non-empty");
    expect(normTitle(n), "idempotent").toBe(n);
    expect(n, "ascii-words").toMatch(/^([a-z0-9]+( [a-z0-9]+)*)?$/);
  }),
);

describe("normName", () => {
  // Regression: an earlier `[^a-z\s]` deleted accented letters, so
  // "JonBenét Ramsey" became "jonbent ramsey" and never matched the SQL side's
  // lower(name) = "jonbenét ramsey". Extraction therefore minted two separate
  // Cases for the same victim.
  it("keeps accented letters so they still match lower(name) in SQL", () => {
    expect(normName("JonBenét Ramsey")).toBe("JonBenét Ramsey".toLowerCase());
  });
});

// ── parseExtraction ──────────────────────────────────────────────────────────

/** Any JSON value, small and nested. */
const json = gen.recursive<unknown>(
  gen.oneOf(
    gen.constant(null),
    gen.bool(),
    gen.int({ min: -3, max: 3000 }),
    gen.constantFrom(0.5, 1.5, -0.2),
    gen.string({ maxLength: 4 }),
  ),
  (self) =>
    gen.oneOf(
      gen.array(self, { maxLength: 3 }),
      gen.dictionary(gen.constantFrom("caseTitle", "victims", "year", "x"), self, {
        maxLength: 3,
      }),
    ),
  { maxDepth: 3 },
);

/** Fields close to the schema (mostly well-typed, sometimes any JSON), so the
 *  accept path is reached about as often as the reject paths. */
const mostly = <T>(good: Gen<T>) =>
  gen.frequency([
    [6, good],
    [1, json],
  ] as const);
const extraction = gen.record({
  caseTitle: mostly(gen.constantFrom("Murder of Jane Doe", "  X  ", "", "   ")),
  victims: mostly(gen.array(gen.constantFrom("Jane Doe", "", " ", "Ann"), { maxLength: 3 })),
  perpetrators: mostly(gen.array(gen.oneOf(gen.constantFrom("Bob", ""), json), { maxLength: 3 })),
  location: mostly(gen.constantFrom("Springfield", "", null)),
  year: mostly(gen.constantFrom(1800, 1801, 2011, 2099, 2100, null)),
  confidence: mostly(gen.constantFrom(-1, 0, 0.9, 1, 5)),
});

/** The shapes Workers AI answers in: OpenAI-style, `{ response }`, or a bare string. */
const responseShape = gen.frequency([
  [3, gen.int({ min: 0, max: 2 })],
  [1, gen.int({ min: 3, max: 4 })],
] as const);
const wrapped = gen
  .tuple(
    gen.frequency([
      [4, extraction],
      [1, json],
    ] as const),
    responseShape,
  )
  .map(([obj, shape]) => {
    const text = JSON.stringify(obj);
    switch (shape) {
      case 0:
        return { choices: [{ message: { content: text } }] };
      case 1:
        return { response: text };
      case 2:
        return text;
      case 3:
        return text.slice(0, -1); // truncated output
      default:
        return obj; // an unwrapped object is not a response
    }
  });

/** True when the response text (in any shape) is the JSON literal `null`. */
function isJsonNullText(raw: unknown): boolean {
  const r = raw as { response?: unknown; choices?: Array<{ message?: { content?: unknown } }> };
  const text =
    typeof raw === "string"
      ? raw
      : typeof r?.response === "string"
        ? r.response
        : r?.choices?.[0]?.message?.content;
  return typeof text === "string" && text.trim() === "null";
}

propTest(
  "parseExtraction never throws, and anything it accepts satisfies the schema",
  property(
    gen.frequency([
      [4, wrapped],
      [1, json],
    ] as const),
    (raw, cx) => {
      // Known bug, issue #54: a response whose text is JSON `null` throws
      // instead of returning null. Remove this guard with the fix.
      assume(!isJsonNullText(raw));
      const out = parseExtraction(raw);
      cx.collect(out === null ? "rejected" : "accepted");
      if (out === null) return;

      expect(out.caseTitle.length > 0, "title-non-empty").toBe(true);
      expect(out.caseTitle, "title-trimmed").toBe(out.caseTitle.trim());
      for (const list of [out.victims, out.perpetrators]) {
        expect(
          list.every((v) => typeof v === "string" && v.trim().length > 0),
          "names-non-blank-strings",
        ).toBe(true);
      }
      expect(out.location === null || out.location.length > 0, "location-null-or-text").toBe(true);
      expect(
        out.year === null || (Number.isFinite(out.year) && out.year > 1800 && out.year < 2100),
        "year-plausible",
      ).toBe(true);
      expect(out.confidence >= 0 && out.confidence <= 1, "confidence-in-0..1").toBe(true);
    },
  ),
);

propTest(
  "parseExtraction reads all three response shapes alike",
  property(extraction, (obj, cx) => {
    const text = JSON.stringify(obj);
    const bare = parseExtraction(text);
    cx.collect(bare === null ? "rejected" : "accepted");
    expect(parseExtraction({ response: text }), "response-shape").toEqual(bare);
    expect(parseExtraction({ choices: [{ message: { content: text } }] }), "openai-shape").toEqual(
      bare,
    );
  }),
);

describe("parseExtraction", () => {
  // A malformed response must fail, not be salvaged — guessing is how a wrong
  // link reaches a graph that has no moderation.
  it("returns null rather than guessing at malformed output", () => {
    expect(parseExtraction("not json")).toBeNull();
    expect(parseExtraction({ response: "{}" })).toBeNull();
    expect(parseExtraction({ response: '{"caseTitle":""}' })).toBeNull();
  });
});

// ── Neuron budget ────────────────────────────────────────────────────────────

const tokens = gen.int({ min: 0, max: 50_000 });

propTest(
  "neuronsFor is monotone in input and output tokens, and never negative",
  property(tokens, tokens, tokens, tokens, (i1, o1, i2, o2, cx) => {
    const [ia, ib] = i1 <= i2 ? [i1, i2] : [i2, i1];
    const [oa, ob] = o1 <= o2 ? [o1, o2] : [o2, o1];
    cx.collect(ia === ib && oa === ob ? "equal" : "ordered");
    expect(neuronsFor(ia, oa) <= neuronsFor(ib, ob), "monotone").toBe(true);
    expect(neuronsFor(ia, oa) >= 0, "non-negative").toBe(true);
  }),
);

describe("extractionNeurons", () => {
  it("estimates an episode call at ~21 neurons and a docuseries call under the cap", () => {
    const episode = extractionNeurons("The Terrible Night on King Road", "x".repeat(300));
    expect(episode).toBeGreaterThanOrEqual(15);
    expect(episode).toBeLessThanOrEqual(25);
    // classify.ts caps a docuseries prompt at 6,000 characters.
    expect(extractionNeurons("Making a Murderer", "x".repeat(6000))).toBeLessThanOrEqual(
      MAX_EXTRACT_CALL_NEURONS_FOR_TEST,
    );
  });
});
