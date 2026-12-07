import { beforeEach, describe, expect, it } from "vitest";
import {
  NOW,
  count,
  exec,
  insertCase,
  insertItem,
  insertSource,
  resetGraph,
  rows,
} from "./_ingest";
import type { Extractor } from "@/server/ingest/extract";
import type { Extracted } from "@/server/ingest/parse";
import { extractPending } from "@/server/ingest/extract";
import { parseExtraction } from "@/server/ingest/parse";

/**
 * Extraction by case scope (ADR-0005), against real D1. Workers AI has no
 * local implementation, so the model is replaced by recorded-shape responses
 * keyed on the prompt title — run through the real parser, so a fixture that
 * the model could not have produced fails here too.
 */

type Reply = Omit<Extracted, "location" | "year"> & {
  location?: string | null;
  year?: number | null;
};

function fakeModel(replies: Record<string, Reply | null>) {
  const calls: Array<{ title: string; overview: string | null }> = [];
  const extractor: Extractor = (title, overview) => {
    calls.push({ title, overview });
    const reply = replies[title];
    if (reply === undefined) throw new Error(`no fixture reply for "${title}"`);
    if (reply === null) return Promise.resolve(null);
    // Workers AI (llama-4-scout) returns OpenAI-style choices; parse it the
    // way production does.
    return Promise.resolve(
      parseExtraction({
        choices: [
          { message: { content: JSON.stringify({ location: null, year: null, ...reply }) } },
        ],
      }),
    );
  };
  return { extractor, calls };
}

const MAM: Reply = {
  caseTitle: "Murder of Teresa Halbach",
  victims: ["Teresa Halbach"],
  perpetrators: ["Steven Avery", "Brendan Dassey"],
  confidence: 0.92,
};

async function seedMakingAMurderer() {
  await insertSource("src_64439", 64439, "Making a Murderer", {
    caseScope: "series",
    overview: "A DNA exoneree becomes a suspect in a grisly new crime.",
  });
  await insertItem("mi_m1", "src_64439", "Eighteen Years Lost", {
    season: 1,
    episode: 1,
    released: "2015-12-18",
  });
  await insertItem("mi_m2", "src_64439", "Turning the Tables", {
    season: 1,
    episode: 2,
    released: "2015-12-18",
  });
  await insertItem("mi_m3", "src_64439", "Plight of the Accused", {
    season: 1,
    episode: 3,
    released: "2015-12-18",
  });
}

beforeEach(async () => {
  await resetGraph();
});

describe("series scope — one docuseries, one Case", () => {
  it("makes one model call for the whole series and attaches every episode", async () => {
    await seedMakingAMurderer();
    const model = fakeModel({ "Making a Murderer": MAM });

    const report = await extractPending({ extractor: model.extractor, now: NOW });

    expect(model.calls).toHaveLength(1);
    // The prompt carries the series overview and every episode.
    expect(model.calls[0]!.overview).toContain("A DNA exoneree");
    expect(model.calls[0]!.overview).toContain("3. Plight of the Accused");

    expect(report).toMatchObject({
      processed: 3,
      llmCalls: 1,
      casesCreated: 1,
      coverageConfirmed: 3,
    });
    expect(await rows(`SELECT DISTINCT case_id, status FROM coverage`)).toEqual([
      { case_id: "case_grp_src_64439", status: "confirmed" },
    ]);
    expect(await rows(`SELECT name, role FROM case_people ORDER BY name`)).toEqual([
      { name: "Brendan Dassey", role: "perpetrator" },
      { name: "Steven Avery", role: "perpetrator" },
      { name: "Teresa Halbach", role: "victim" },
    ]);
    expect(
      await count(`SELECT count(*) n FROM media_items WHERE extraction_status = 'pending'`),
    ).toBe(0);
  });

  it("a later season joins the same Case with no model call", async () => {
    await seedMakingAMurderer();
    await extractPending({
      extractor: fakeModel({ "Making a Murderer": MAM }).extractor,
      now: NOW,
    });

    await insertItem("mi_m11", "src_64439", "Part 2, Episode 1", {
      season: 2,
      episode: 1,
      released: "2018-10-19",
    });
    const model = fakeModel({});
    const report = await extractPending({ extractor: model.extractor, now: NOW });

    expect(model.calls).toHaveLength(0);
    expect(report).toMatchObject({ processed: 1, inherited: 1, llmCalls: 0 });
    expect(
      await rows(`SELECT case_id, status FROM coverage WHERE media_item_id = 'mi_m11'`),
    ).toEqual([{ case_id: "case_grp_src_64439", status: "confirmed" }]);
  });

  it("resolves onto an existing Case by person name — new Tellings for an existing Story", async () => {
    // The Menendez case already exists from Dateline and 20/20.
    await insertCase("case_dev_menendez", "Menendez killings", [
      ["Jose Menendez", "victim"],
      ["Kitty Menendez", "victim"],
      ["Lyle Menendez", "perpetrator"],
      ["Erik Menendez", "perpetrator"],
    ]);
    // A decoy sharing one name, to show the best-supported Case wins.
    await insertCase("case_decoy", "Unrelated Menendez case", [["Erik Menendez", "victim"]]);
    await insertSource("src_225037", 225037, "Menendez + Menudo", { caseScope: "series" });
    await insertItem("mi_x1", "src_225037", "Episode 1", { season: 1, episode: 1 });
    await insertItem("mi_x2", "src_225037", "Episode 2", { season: 1, episode: 2 });

    const report = await extractPending({
      now: NOW,
      extractor: fakeModel({
        "Menendez + Menudo": {
          caseTitle: "Menendez murders",
          victims: ["Jose Menendez", "Kitty Menendez"],
          perpetrators: ["Lyle Menendez", "Erik Menendez"],
          confidence: 0.9,
        },
      }).extractor,
    });

    expect(report.casesCreated).toBe(0);
    expect(await rows(`SELECT DISTINCT case_id FROM coverage`)).toEqual([
      { case_id: "case_dev_menendez" },
    ]);
  });

  it("follows the merge chain: a group whose Case was merged attaches to the survivor", async () => {
    await seedMakingAMurderer();
    await extractPending({
      extractor: fakeModel({ "Making a Murderer": MAM }).extractor,
      now: NOW,
    });

    // A human merged the docuseries' Case into an older one, then the merge's
    // Coverage move was undone by hand — the link still names the loser.
    await insertCase("case_avery", "Teresa Halbach murder");
    await exec(`UPDATE cases SET merged_into = 'case_avery' WHERE id = 'case_grp_src_64439'`);

    await insertItem("mi_m11", "src_64439", "Part 2, Episode 1", { season: 2, episode: 1 });
    await extractPending({ extractor: fakeModel({}).extractor, now: NOW });
    expect(await rows(`SELECT case_id FROM coverage WHERE media_item_id = 'mi_m11'`)).toEqual([
      { case_id: "case_avery" },
    ]);
  });

  it("name hits on a merged-away Case count toward its survivor", async () => {
    await insertCase("case_survivor", "Survivor");
    await insertCase("case_loser", "Loser", [["Teresa Halbach", "victim"]], "case_survivor");
    await seedMakingAMurderer();
    await extractPending({
      extractor: fakeModel({ "Making a Murderer": MAM }).extractor,
      now: NOW,
    });
    expect(await rows(`SELECT DISTINCT case_id FROM coverage`)).toEqual([
      { case_id: "case_survivor" },
    ]);
  });

  it("low confidence goes to the review queue, and inherited episodes stay proposed", async () => {
    await seedMakingAMurderer();
    await extractPending({
      now: NOW,
      extractor: fakeModel({ "Making a Murderer": { ...MAM, confidence: 0.6 } }).extractor,
    });
    expect(await rows(`SELECT DISTINCT status, confidence FROM coverage`)).toEqual([
      { status: "proposed", confidence: 0.6 },
    ]);

    await insertItem("mi_m11", "src_64439", "Part 2, Episode 1", { season: 2, episode: 1 });
    await extractPending({ extractor: fakeModel({}).extractor, now: NOW });
    expect(await rows(`SELECT status FROM coverage WHERE media_item_id = 'mi_m11'`)).toEqual([
      { status: "proposed" },
    ]);
  });

  it("if a human rejected the group's links, new episodes are judged on their own", async () => {
    await seedMakingAMurderer();
    await extractPending({
      extractor: fakeModel({ "Making a Murderer": MAM }).extractor,
      now: NOW,
    });
    await exec(`UPDATE coverage SET status = 'rejected'`);

    await insertItem("mi_m11", "src_64439", "Zellner Takes the Case", {
      season: 2,
      episode: 1,
      overview: "Kathleen Zellner takes on Steven Avery's case.",
    });
    const model = fakeModel({
      "Zellner Takes the Case": { ...MAM, caseTitle: "Avery appeal", confidence: 0.8 },
    });
    await extractPending({ extractor: model.extractor, now: NOW });
    expect(model.calls.map((c) => c.title)).toEqual(["Zellner Takes the Case"]);
  });

  it("an unparseable reply fails the whole group in one call, not once per episode", async () => {
    await seedMakingAMurderer();
    const model = fakeModel({ "Making a Murderer": null });
    const report = await extractPending({ extractor: model.extractor, now: NOW });
    expect(model.calls).toHaveLength(1);
    expect(report.failed).toBe(3);
    expect(
      await count(`SELECT count(*) n FROM media_items WHERE extraction_status = 'failed'`),
    ).toBe(3);
  });
});

describe("season scope — one Case per season", () => {
  it("makes one call per season and keeps the seasons' Cases apart", async () => {
    await insertSource("src_135134", 135134, "Wild Crime", { caseScope: "season" });
    await insertItem("mi_w11", "src_135134", "Episode 1", {
      season: 1,
      episode: 1,
      overview: "Sherri Miller and Jim Kwasnik vanish.",
    });
    await insertItem("mi_w12", "src_135134", "Episode 2", { season: 1, episode: 2 });
    await insertItem("mi_w21", "src_135134", "Episode 1", {
      season: 2,
      episode: 1,
      overview: "Cary Stayner kills four women near Yosemite.",
    });

    const model = fakeModel({
      "Wild Crime (season 1)": {
        caseTitle: "Disappearance of Sherri Miller and Jim Kwasnik",
        victims: ["Sherri Miller", "Jim Kwasnik"],
        perpetrators: [],
        confidence: 0.85,
      },
      "Wild Crime (season 2)": {
        caseTitle: "Yosemite murders",
        victims: [],
        perpetrators: ["Cary Stayner"],
        confidence: 0.85,
      },
    });
    const report = await extractPending({ extractor: model.extractor, now: NOW });

    expect(model.calls).toHaveLength(2);
    // "Episode 1" twice in one Source is not a within-source duplicate.
    expect(report.duplicatesFlagged).toBe(0);
    expect(
      await rows(`SELECT media_item_id, case_id FROM coverage ORDER BY media_item_id`),
    ).toEqual([
      { media_item_id: "mi_w11", case_id: "case_grp_src_135134_s1" },
      { media_item_id: "mi_w12", case_id: "case_grp_src_135134_s1" },
      { media_item_id: "mi_w21", case_id: "case_grp_src_135134_s2" },
    ]);
  });
});

describe("episode scope — anthologies and films", () => {
  it("one call per episode; real within-source duplicates still skip the model", async () => {
    await insertSource("src_206816", 206816, "Death in the Dorms");
    await insertItem("mi_d1", "src_206816", "Victim One", { released: "2023-01-05" });
    await insertItem("mi_d2", "src_206816", "Victim Two", { released: "2023-01-05" });
    // The same story re-listed — processed after the original (older date).
    await insertItem("mi_d3", "src_206816", "Victim One", { released: "2022-01-01" });

    const model = fakeModel({
      "Victim One": {
        caseTitle: "Murder of Victim One",
        victims: ["Victim One"],
        perpetrators: [],
        confidence: 0.8,
      },
      "Victim Two": {
        caseTitle: "Murder of Victim Two",
        victims: ["Victim Two"],
        perpetrators: [],
        confidence: 0.8,
      },
    });
    const report = await extractPending({ extractor: model.extractor, now: NOW });

    expect(model.calls).toHaveLength(2);
    expect(report.duplicatesFlagged).toBe(1);
    expect(await count(`SELECT count(DISTINCT case_id) n FROM coverage`)).toBe(2);
  });

  it("films in the bucket are never each other's duplicates", async () => {
    await insertSource("src_films", -1, "Documentary films");
    await insertItem("mi_film_1", "src_films", "The Staircase", {
      kind: "film",
      released: "1998-01-01",
    });
    await insertItem("mi_film_2", "src_films", "The Staircase", {
      kind: "film",
      released: "2004-01-01",
    });
    const model = fakeModel({
      "The Staircase": {
        caseTitle: "Death of Kathleen Peterson",
        victims: ["Kathleen Peterson"],
        perpetrators: [],
        confidence: 0.8,
      },
    });
    const report = await extractPending({ extractor: model.extractor, now: NOW });
    expect(report.duplicatesFlagged).toBe(0);
    expect(model.calls).toHaveLength(2);
    // Both resolve to one Case through the shared victim name.
    expect(await count(`SELECT count(DISTINCT case_id) n FROM coverage`)).toBe(1);
  });
});

describe("budget and idempotency", () => {
  it("stops at the model-call budget and leaves the rest pending for the next run", async () => {
    await seedMakingAMurderer();
    await insertSource("src_26101", 26101, "The Keepers", { caseScope: "series" });
    await insertItem("mi_k1", "src_26101", "The Murder", {
      season: 1,
      episode: 1,
      released: "2017-05-19",
    });

    const replies = {
      "Making a Murderer": MAM,
      "The Keepers": {
        caseTitle: "Murder of Catherine Cesnik",
        victims: ["Catherine Cesnik"],
        perpetrators: [],
        confidence: 0.9,
      },
    };
    const first = await extractPending({
      extractor: fakeModel(replies).extractor,
      now: NOW,
      llmBudget: 1,
    });
    expect(first.llmCalls).toBe(1);
    expect(
      await count(`SELECT count(*) n FROM media_items WHERE extraction_status = 'pending'`),
    ).toBeGreaterThan(0);

    await extractPending({ extractor: fakeModel(replies).extractor, now: NOW, llmBudget: 1 });
    expect(
      await count(`SELECT count(*) n FROM media_items WHERE extraction_status = 'pending'`),
    ).toBe(0);
  });

  it("a second run over a settled queue changes nothing", async () => {
    await seedMakingAMurderer();
    await extractPending({
      extractor: fakeModel({ "Making a Murderer": MAM }).extractor,
      now: NOW,
    });
    const before = await rows(`SELECT id, case_id, status FROM coverage ORDER BY id`);

    const model = fakeModel({});
    const again = await extractPending({ extractor: model.extractor, now: NOW });
    expect(again.processed).toBe(0);
    expect(model.calls).toHaveLength(0);
    expect(await rows(`SELECT id, case_id, status FROM coverage ORDER BY id`)).toEqual(before);
  });
});
