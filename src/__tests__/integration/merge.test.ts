import { env } from "cloudflare:test";
import { drizzle } from "drizzle-orm/d1";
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
import * as schema from "@/db/schema";
import { resolveCaseId } from "@/server/coverage-points";
import { mergeInto, recentMerges, undoMerge } from "@/server/merge-data";
import { follow } from "@/server/story-data";

/**
 * Merge and undo against real D1. Merge is the primary correction on the
 * case graph and undo is the whole safety net (ADR-0002), so what moves, what
 * comes back, and what the Undo list shows are pinned on the real SQL —
 * including the correlated subquery that picks the merge still in effect.
 */

const d = drizzle(env.DB, { schema });
const sec = (n: number) => new Date(NOW.getTime() + n * 1000);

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

const caseOf = async (coverageId: string) =>
  (await rows<{ case_id: string }>(`SELECT case_id FROM coverage WHERE id = ?`, coverageId))[0]
    ?.case_id;

beforeEach(async () => {
  await exec(`DELETE FROM watchlist`);
  await resetGraph(); // graph_audit first: it references user
  await exec(`DELETE FROM user`);
  await exec(
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
     VALUES ('ed', 'Editor', 'ed@example.test', 0, unixepoch(), unixepoch()),
            ('reader', 'Reader', 'r@example.test', 0, unixepoch(), unixepoch())`,
  );
  await insertSource("src_dl", 78, "Dateline");
  await insertSource("src_2020", 2035, "20/20");
  await insertCase("survivor", "Murder of Leslie Preer", [["Leslie Preer", "victim"]]);
  await insertCase("loser", "Chevy Chase killing", [["Leslie Preer", "victim"]]);
  const recent = new Date(NOW.getTime() - 10 * 86_400_000).toISOString().slice(0, 10);
  await insertItem("m_s", "src_dl", "A Perfect Spring Morning", {
    released: recent,
    status: "extracted",
  });
  await insertItem("m_l1", "src_2020", "First Comes Love", {
    released: recent,
    status: "extracted",
  });
  await insertItem("m_l2", "src_2020", "Part Two", { released: recent, status: "extracted" });
  await link("m_s", "survivor");
  await link("m_l1", "loser");
  await link("m_l2", "loser", "proposed");
});

describe("mergeInto", () => {
  it("moves every link, sets merged_into, audits it, and recomputes Heat", async () => {
    const { moved, auditId } = await mergeInto(d, "ed", "loser", "survivor", NOW);
    expect(moved).toBe(2);
    expect(await caseOf("cov_m_l1")).toBe("survivor");
    expect(await caseOf("cov_m_l2")).toBe("survivor");
    expect(await rows(`SELECT merged_into FROM cases WHERE id = 'loser'`)).toEqual([
      { merged_into: "survivor" },
    ]);

    const [audit] = await rows<{ action: string; actor_id: string; detail: string }>(
      `SELECT action, actor_id, detail FROM graph_audit WHERE id = ?`,
      auditId,
    );
    expect(audit.action).toBe("merge");
    expect(audit.actor_id).toBe("ed");
    expect(JSON.parse(audit.detail).movedCoverage.sort()).toEqual(["cov_m_l1", "cov_m_l2"]);

    // Dateline and 20/20 now both cover the survivor within 90 days.
    expect(await rows(`SELECT source_count_90d AS n FROM cases WHERE id = 'survivor'`)).toEqual([
      { n: 2 },
    ]);
    // Old links resolve to the survivor.
    expect(await resolveCaseId(d, "loser")).toBe("survivor");
  });

  it("refuses a self-merge, and a merge into or out of a merged-away story", async () => {
    await expect(mergeInto(d, "ed", "survivor", "survivor", NOW)).rejects.toThrow(/itself/);
    await insertCase("third", "Another");
    await mergeInto(d, "ed", "loser", "survivor", NOW);
    await expect(mergeInto(d, "ed", "third", "loser", sec(1))).rejects.toThrow(/merged/);
    await expect(mergeInto(d, "ed", "loser", "third", sec(1))).rejects.toThrow(/merged/);
    expect(await count(`SELECT count(*) AS n FROM graph_audit`)).toBe(1);
  });

  it("carries followers of the loser to the survivor", async () => {
    await follow(d, "reader", "loser");
    await mergeInto(d, "ed", "loser", "survivor", NOW);
    expect(
      await rows(`SELECT case_id FROM watchlist WHERE user_id = 'reader' ORDER BY case_id`),
    ).toEqual([{ case_id: "loser" }, { case_id: "survivor" }]);
  });
});

describe("undoMerge", () => {
  it("returns exactly the links the merge moved, and nothing linked since", async () => {
    const { auditId } = await mergeInto(d, "ed", "loser", "survivor", NOW);
    // After the merge, ingest links a new telling to the survivor.
    await insertItem("m_new", "src_dl", "New", { status: "extracted" });
    await link("m_new", "survivor");

    await undoMerge(d, "ed", auditId, sec(5));
    expect(await caseOf("cov_m_l1")).toBe("loser");
    expect(await caseOf("cov_m_l2")).toBe("loser");
    expect(await caseOf("cov_m_new")).toBe("survivor");
    expect(await caseOf("cov_m_s")).toBe("survivor");
    expect(await rows(`SELECT merged_into FROM cases WHERE id = 'loser'`)).toEqual([
      { merged_into: null },
    ]);
    expect(await rows(`SELECT action, detail FROM graph_audit WHERE action = 'reverse'`)).toEqual([
      { action: "reverse", detail: JSON.stringify({ reversed: auditId }) },
    ]);
    expect(await rows(`SELECT source_count_90d AS n FROM cases WHERE id = 'survivor'`)).toEqual([
      { n: 1 },
    ]);
    expect(await resolveCaseId(d, "loser")).toBe("loser");
  });

  it("can't be undone twice, or applied to something that isn't a merge", async () => {
    const { auditId } = await mergeInto(d, "ed", "loser", "survivor", NOW);
    await undoMerge(d, "ed", auditId, sec(1));
    await expect(undoMerge(d, "ed", auditId, sec(2))).rejects.toThrow(/already been undone/);
    await expect(undoMerge(d, "ed", "nope", sec(2))).rejects.toThrow(/Not a merge/);
  });

  it("drops only the follows the merge created", async () => {
    await follow(d, "reader", "loser");
    await exec(
      `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
       VALUES ('both', 'Both', 'b@example.test', 0, unixepoch(), unixepoch())`,
    );
    await follow(d, "both", "loser");
    await follow(d, "both", "survivor");
    const { auditId } = await mergeInto(d, "ed", "loser", "survivor", NOW);
    await undoMerge(d, "ed", auditId, sec(1));
    expect(await rows(`SELECT user_id, case_id FROM watchlist ORDER BY user_id, case_id`)).toEqual([
      { user_id: "both", case_id: "loser" },
      { user_id: "both", case_id: "survivor" },
      { user_id: "reader", case_id: "loser" },
    ]);
  });
});

describe("recentMerges (the Undo list)", () => {
  it("lists merges in effect, newest first, with what they moved", async () => {
    await insertCase("third", "A third", []);
    await insertItem("m_t", "src_dl", "T", { status: "extracted" });
    await link("m_t", "third");
    await mergeInto(d, "ed", "loser", "survivor", NOW);
    await mergeInto(d, "ed", "third", "survivor", sec(10));
    expect(await recentMerges(d)).toEqual([
      expect.objectContaining({
        loserTitle: "A third",
        survivorTitle: "Murder of Leslie Preer",
        movedCount: 1,
      }),
      expect.objectContaining({ loserTitle: "Chevy Chase killing", movedCount: 2 }),
    ]);
  });

  it("drops an undone merge, and shows only the latest after merge → undo → merge", async () => {
    const first = await mergeInto(d, "ed", "loser", "survivor", NOW);
    await undoMerge(d, "ed", first.auditId, sec(1));
    expect(await recentMerges(d)).toEqual([]);
    // Re-merged within the same second as the undo: `at` ties, the id decides.
    const again = await mergeInto(d, "ed", "loser", "survivor", new Date(sec(1).getTime() + 400));
    const list = await recentMerges(d);
    expect(list.map((m) => m.auditId)).toEqual([again.auditId]);
  });

  it("follows a chain: a survivor later merged away still resolves", async () => {
    await insertCase("final", "Final");
    await mergeInto(d, "ed", "loser", "survivor", NOW);
    await mergeInto(d, "ed", "survivor", "final", sec(5));
    expect(await resolveCaseId(d, "loser")).toBe("final");
    expect(await caseOf("cov_m_l1")).toBe("final");
    // Undoing the second merge returns the survivor's links, including the
    // ones it had gained from the first.
    const [second] = await recentMerges(d);
    await undoMerge(d, "ed", second.auditId, sec(6));
    expect(await caseOf("cov_m_l1")).toBe("survivor");
    expect(await resolveCaseId(d, "loser")).toBe("survivor");
  });
});
