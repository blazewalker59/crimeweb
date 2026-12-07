import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import { SEED } from "../_fixtures/seed";
import { IDAHO_GOOD, asWorkersAi } from "../_fixtures/narration";
import { NOW, exec, insertCase, insertItem, insertSource, resetGraph, rows } from "./_ingest";
import * as schema from "@/db/schema";
import { DAILY_SHARE, recordUsage, usageRow, utcDay } from "@/server/ingest/ai-budget";
import {
  MAX_ATTEMPTS,
  narrateStories,
  narrationRow,
  requestRegeneration,
} from "@/server/ingest/narrate";
import { loadNarrations, loadStoryInputs } from "@/server/story-data";
import {
  loadNarrationEditor,
  loadNarrationSummaries,
  saveNarrationEdits,
} from "@/server/narration-data";
import { buildStory } from "@/lib/story";
import { toPlainText } from "@/lib/spoiler-shield";

/**
 * The narration cron against real D1: what it caches, when it regenerates,
 * that it never overwrites an editor, and that it stays inside the day's
 * neuron budget. The model is faked — Workers AI has no local implementation.
 */

const d = drizzle(env.DB, { schema });

async function link(mediaId: string, caseId: string, status = "confirmed") {
  await exec(
    `INSERT INTO coverage (id, media_item_id, case_id, confidence, provenance, status, created_at)
     VALUES (?, ?, ?, 0.9, 'llm', ?, unixepoch())`,
    `cov_${mediaId}`,
    mediaId,
    caseId,
    status,
  );
}

async function seedIdaho() {
  await insertSource("src_dl", 78, "Dateline");
  await insertSource("src_2020", 2035, "20/20");
  await insertCase("idaho", "University of Idaho killings", [["Bryan Kohberger", "perpetrator"]]);
  for (const t of SEED.idaho) {
    await insertItem(t.mediaId, t.sourceName === "Dateline" ? "src_dl" : "src_2020", t.title, {
      overview: t.overview,
      released: t.releasedAt!,
      status: "extracted",
    });
    await link(t.mediaId, "idaho");
  }
}

/** A fake model that records each prompt it was shown. */
function fakeModel(body: unknown = IDAHO_GOOD) {
  const prompts: Array<string> = [];
  return {
    prompts,
    narrator: (p: { system: string; user: string }) => {
      prompts.push(p.user);
      return Promise.resolve(asWorkersAi(body));
    },
  };
}

beforeEach(async () => {
  for (const t of ["story_narration", "ai_usage", "watchlist", "user"])
    await exec(`DELETE FROM ${t}`);
  await resetGraph();
  await seedIdaho();
});

describe("narrateStories", () => {
  it("narrates a story once, caches the validated draft, and records the spend", async () => {
    const model = fakeModel();
    const report = await narrateStories({ now: NOW, narrator: model.narrator });
    expect(report).toMatchObject({ stale: 1, generated: 1, failed: 0, rejectedFields: 0 });

    const row = (await narrationRow(d, "idaho"))!;
    expect(row.inputHash).toMatch(/^v1-/);
    expect(row.model).toBe("@cf/meta/llama-4-scout-17b-16e-instruct");
    expect(row.attempts).toBe(0);
    expect((row.draft as { chapters: Record<string, unknown> }).chapters.crime).toBeDefined();

    // usage: 700 prompt + 600 completion tokens → 64 neurons.
    expect(await usageRow(d, utcDay(NOW), "narrate")).toMatchObject({ calls: 1, neurons: 64 });

    // Nothing changed: the next run makes no call.
    const again = await narrateStories({ now: NOW, narrator: model.narrator });
    expect(again).toMatchObject({ stale: 0, generated: 0 });
    expect(model.prompts).toHaveLength(1);
  });

  it("only confirmed tellings are narrated, and a proposed link changes nothing", async () => {
    await insertItem("mi_proposed", "src_dl", "A Guess", {
      overview: "Unrelated.",
      status: "extracted",
    });
    await link("mi_proposed", "idaho", "proposed");
    const model = fakeModel();
    await narrateStories({ now: NOW, narrator: model.narrator });
    expect(model.prompts[0]).not.toContain("A Guess");
  });

  it("regenerates when the telling set changes, and never touches an editor's edits", async () => {
    const model = fakeModel();
    await narrateStories({ now: NOW, narrator: model.narrator });
    await exec(
      `UPDATE story_narration SET edits = ? WHERE case_id = 'idaho'`,
      JSON.stringify({ chapters: { crime: { title: "King Road, 4 a.m." } } }),
    );

    await insertItem("mi_new", "src_dl", "The Plea", {
      overview: "The families hear the plea.",
      released: "2025-12-01",
      status: "extracted",
    });
    await link("mi_new", "idaho");
    const report = await narrateStories({ now: NOW, narrator: model.narrator });
    expect(report.generated).toBe(1);
    expect(model.prompts).toHaveLength(2);
    expect(model.prompts[1]).toContain("The Plea");

    const row = (await narrationRow(d, "idaho"))!;
    expect(row.edits).toEqual({ chapters: { crime: { title: "King Road, 4 a.m." } } });

    // Readers get the edit over the fresh draft.
    const narration = (await loadNarrations(d, ["idaho"])).get("idaho")!;
    expect(narration.chapters.crime).toMatchObject({ title: "King Road, 4 a.m.", by: "human" });
    expect(narration.chapters.trail?.by).toBe("ai");
  });

  it("gives up on a failing telling set after three tries, until it changes or an editor asks", async () => {
    const failing = () => Promise.reject(new Error("model unavailable"));
    for (let i = 0; i < MAX_ATTEMPTS + 1; i++)
      await narrateStories({ now: NOW, narrator: failing });
    const row = (await narrationRow(d, "idaho"))!;
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect(row.lastError).toBe("model unavailable");
    expect(row.draft).toBeNull();
    // A failed call is still counted against the budget, at its ceiling.
    expect((await usageRow(d, utcDay(NOW), "narrate"))!.calls).toBe(MAX_ATTEMPTS);

    await requestRegeneration(d, "idaho", NOW);
    const model = fakeModel();
    expect((await narrateStories({ now: NOW, narrator: model.narrator })).generated).toBe(1);
    expect((await narrationRow(d, "idaho"))!.requestedAt).toBeNull();
  });

  it("an unparseable response is a failure, and keeps the last good draft", async () => {
    await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    await requestRegeneration(d, "idaho", NOW);
    const report = await narrateStories({
      now: NOW,
      narrator: () => Promise.resolve({ response: "I'd rather not." }),
    });
    expect(report.failed).toBe(1);
    const row = (await narrationRow(d, "idaho"))!;
    expect(row.draft).not.toBeNull();
    expect(row.lastError).toMatch(/schema/);
  });

  it("stops at its daily share", async () => {
    await recordUsage(d, NOW, "narrate", 30, DAILY_SHARE.narrate - 20);
    const model = fakeModel();
    const report = await narrateStories({ now: NOW, narrator: model.narrator });
    expect(report).toMatchObject({ generated: 0, budgetExhausted: true });
    expect(model.prompts).toHaveLength(0);
  });

  it("stops at the shared ceiling, even with its own share untouched", async () => {
    await recordUsage(d, NOW, "extract", 500, 8_950);
    const report = await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    expect(report.budgetExhausted).toBe(true);
    // A new UTC day starts afresh.
    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    expect(
      (await narrateStories({ now: tomorrow, narrator: fakeModel().narrator })).generated,
    ).toBe(1);
  });

  it("narrates requested stories first, then followed ones", async () => {
    await insertCase("other", "Murder of Kristil Krug");
    await insertItem("mi_krug", "src_dl", "He's Right Behind You", {
      overview: SEED.krug[0].overview,
      status: "extracted",
    });
    await link("mi_krug", "other");
    await exec(
      `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
       VALUES ('u1', 'u1', 'u1@example.test', 0, unixepoch(), unixepoch())`,
    );
    await exec(
      `INSERT INTO watchlist (user_id, case_id, added_at) VALUES ('u1', 'other', unixepoch())`,
    );

    const model = fakeModel({ tellings: [], chapters: [], recap: [] });
    await narrateStories({ now: NOW, narrator: model.narrator, maxCalls: 1 });
    expect(model.prompts[0]).toContain("Kristil Krug");

    await requestRegeneration(d, "other", NOW);
    await narrateStories({ now: NOW, narrator: model.narrator, maxCalls: 1 });
    expect(model.prompts[1]).toContain("Kristil Krug");
  });

  it("reaches the reader: AI chapter titles through buildStory, from the cache alone", async () => {
    await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    const input = (await loadStoryInputs(d, ["idaho"])).get("idaho")!;
    const s = buildStory({
      ...input,
      waves: [],
      reader: { watched: new Set(), following: null, shield: true },
    });
    expect(toPlainText(s.chapters[0].title)).toBe("Four Doors on King Road");
    expect(JSON.stringify(s)).not.toContain("Kohberger");
  });
});

describe("the ai_usage ledger", () => {
  it("adds up calls and neurons per UTC day and purpose", async () => {
    await recordUsage(d, NOW, "extract", 3, 45);
    await recordUsage(d, NOW, "extract", 2, 30);
    expect(await rows(`SELECT day, purpose, calls, neurons FROM ai_usage`)).toEqual([
      { day: "2026-12-06", purpose: "extract", calls: 5, neurons: 75 },
    ]);
  });
});

describe("the Cutting Room's narration bench", () => {
  async function editorUser() {
    await exec(
      `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
       VALUES ('ed', 'Editor', 'ed@example.test', 0, unixepoch(), unixepoch())`,
    );
  }

  it("lists each story's narration status", async () => {
    expect((await loadNarrationSummaries(d)).map((s) => [s.caseId, s.status])).toEqual([
      ["idaho", "never"],
    ]);
    await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    expect((await loadNarrationSummaries(d))[0].status).toBe("fresh");
    await requestRegeneration(d, "idaho", NOW);
    expect((await loadNarrationSummaries(d))[0].status).toBe("requested");
  });

  it("saves an editor's overrides, keeps them through a redraft, and warns about spoilers", async () => {
    await editorUser();
    await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    const { warnings } = await saveNarrationEdits(
      d,
      "ed",
      "idaho",
      {
        spans: {
          [SEED.idaho[0].mediaId]: { opens: "crime", reaches: "trail", skips: [] },
          not_this_story: { opens: "crime", reaches: "after", skips: [] },
        },
        chapters: { crime: { title: "  King Road,\n4 a.m.  ", logline: "He pleaded guilty." } },
        recap: { trail: "" },
      },
      NOW,
    );
    expect(warnings).toEqual([expect.stringMatching(/^Chapter crime: /)]);

    const ed = (await loadNarrationEditor(d, "idaho"))!;
    expect(ed.editedBy).toBe("Editor");
    expect(ed.chapters[0].edit).toEqual({
      title: "King Road, 4 a.m.",
      logline: "He pleaded guilty.",
    });
    expect(ed.tellings.find((t) => t.mediaId === SEED.idaho[0].mediaId)!.edit?.reaches).toBe(
      "trail",
    );
    expect(ed.tellings.every((t) => t.mediaId !== "not_this_story")).toBe(true);
    expect(ed.recap.find((r) => r.phase === "trail")!.edit).toBe("");

    await requestRegeneration(d, "idaho", NOW);
    await narrateStories({ now: NOW, narrator: fakeModel().narrator });
    expect((await loadNarrationEditor(d, "idaho"))!.chapters[0].edit?.title).toBe(
      "King Road, 4 a.m.",
    );
  });

  it("clearing every edit stores none", async () => {
    await editorUser();
    await saveNarrationEdits(d, "ed", "idaho", { chapters: { crime: { title: "X" } } }, NOW);
    await saveNarrationEdits(d, "ed", "idaho", {}, NOW);
    expect((await narrationRow(d, "idaho"))!.edits).toBeNull();
  });
});
