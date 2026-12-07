import { describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import type { CoveragePoint } from "@/lib/convergence";
import type { ReaderState, TellingRow } from "@/lib/story";
import { convergencesSince, groupByCase, waves } from "@/lib/convergence";
import { composeShelf, firstSentence, lagLabel, relayLabel, toCard } from "@/lib/shelf";
import { buildStory } from "@/lib/story";

const TITLES: Record<string, string> = {
  idaho: "University of Idaho killings",
  rossi: "Nicholas Rossi fugitive case",
  read: "Death of John O'Keefe",
  sementilli: "Murder of Fabio Sementilli",
  bish: "Murder of Molly Bish",
  atrops: "Murder of Deborah Atrops",
};

const points = (id: string, tellings: Array<TellingRow>): Array<CoveragePoint> =>
  tellings.map((t) => ({
    mediaId: t.mediaId,
    caseId: id,
    sourceId: t.sourceName,
    sourceName: t.sourceName,
    title: t.title,
    releasedAt: t.releasedAt!,
  }));

function stories(reader: (id: string) => ReaderState) {
  const all = Object.keys(TITLES).flatMap((id) => points(id, SEED[id]));
  const byCase = groupByCase(all);
  return {
    views: Object.keys(TITLES).map((id) =>
      buildStory({
        case: {
          id,
          displayTitle: TITLES[id],
          summary: null,
          location: null,
          occurredYear: null,
          isProvisional: false,
        },
        people: [],
        tellings: SEED[id],
        waves: waves(byCase.get(id) ?? []),
        reader: reader(id),
      }),
    ),
    convergences: convergencesSince(all, null),
  };
}

const nobody = (): ReaderState => ({ watched: new Set(), following: null, shield: true });

describe("composeShelf", () => {
  it("features a story that broke wide for a reader who follows nothing", () => {
    const { views, convergences } = stories(nobody);
    const shelf = composeShelf(views, convergences);
    expect(shelf.hero).toBeNull();
    expect(shelf.featured?.story.id).toBe(shelf.brokeWide[0].card.id);
    expect(shelf.following).toEqual([]);
    // One programme each: Bish and Atrops.
    expect(shelf.premieres.map((c) => c.id).sort()).toEqual(["atrops", "bish"]);
    // Idaho and Read reached a verdict; the rest are still waiting.
    expect(shelf.waiting.map((c) => c.id)).not.toContain("idaho");
    expect(shelf.waiting.map((c) => c.id)).not.toContain("read");
    // And a row never repeats the one above it: Bish and Atrops are still
    // waiting for an ending, but they are already on the shelf as told once.
    expect(shelf.waiting.map((c) => c.id)).not.toContain("bish");
    expect(shelf.waiting.map((c) => c.id)).not.toContain("atrops");
    expect(shelf.waiting.length).toBeGreaterThan(0);
  });

  it("leads with the story you're in the middle of, and flags new tellings", () => {
    const dateline = (id: string) => SEED[id].find((t) => t.sourceName === "Dateline")!.mediaId;
    const { views, convergences } = stories((id) =>
      id === "idaho" || id === "rossi"
        ? {
            watched: new Set([dateline(id)]),
            following: { since: "2024-01-01", lastSeenAt: "2025-12-01" },
            shield: true,
          }
        : nobody(),
    );
    const shelf = composeShelf(views, convergences);
    expect(shelf.hero?.story.id).toBe("idaho");
    expect(shelf.featured).toBeNull();
    expect(shelf.newChapters.map((n) => n.card.id)).toEqual(["rossi"]);
    // Rossi's new 20/20 retells what Dateline covered: an alternate angle.
    expect(shelf.newChapters[0].telling.alternate).toBe(true);
    expect(shelf.following.map((c) => c.id)).toEqual(["rossi", "idaho"]);
  });

  it("orders broke-wide cards newest first, one per story", () => {
    const { views, convergences } = stories(nobody);
    const ids = composeShelf(views, convergences).brokeWide.map((w) => w.card.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("read");
  });
});

describe("cards and labels", () => {
  it("labels progress and the next step", () => {
    const { views } = stories(nobody);
    const card = toCard(views.find((v) => v.id === "idaho")!);
    expect(card.progressLabel).toBe("Not started");
    expect(card.next?.sourceName).toBe("Dateline");
    expect(card.pips).toEqual(["told", "told", "told", "told", "told"]);
  });

  it("names a same-night tie as a tie", () => {
    const { convergences } = stories(nobody);
    const sem = convergences.find((c) => c.caseId === "sementilli")!;
    expect(lagLabel(sem)).toBe("Same night");
    expect(relayLabel(sem)).toBe("20/20 + Dateline");
    const read = convergences.find((c) => c.caseId === "read")!;
    expect(lagLabel(read)).toBe("1 day apart");
    expect(relayLabel(read)).toBe("20/20 → Dateline");
  });

  it("cuts a redaction at the end of its first sentence", () => {
    expect(firstSentence([{ text: "One " }, { sealed: 4 }, { text: " two. Three." }])).toEqual([
      { text: "One " },
      { sealed: 4 },
      { text: " two." },
    ]);
  });
});
