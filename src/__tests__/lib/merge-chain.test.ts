import { expect } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { followMergeChain } from "@/lib/merge-chain";

/**
 * A merge map over six case ids. Each id is either absent (no such case),
 * live (`null`), or merged into another id — any of the six, itself (a
 * self-loop), or "gone", which never exists (a dangling pointer). Cycles and
 * self-loops come up often: only a hand-edited database makes them, and the
 * function promises to survive them anyway.
 */
const IDS = ["a", "b", "c", "d", "e", "f"] as const;
const edge = gen.constantFrom<"absent" | string | null>("absent", null, ...IDS, "gone");
const mergeMap = gen
  .tuple(edge, edge, edge, edge, edge, edge)
  .map((edges) =>
    Object.fromEntries(
      IDS.flatMap((id, i) => (edges[i] === "absent" ? [] : [[id, edges[i]] as const])),
    ),
  );

const lookup = (edges: Record<string, string | null>) => (id: string) =>
  Promise.resolve(id in edges ? edges[id] : undefined);

/** Ids reachable from `start` by following edges, in order, stopping at a repeat. */
function walk(edges: Record<string, string | null>, start: string): Array<string> {
  const seen: Array<string> = [];
  let cur: string | null = start;
  while (cur !== null && !seen.includes(cur)) {
    seen.push(cur);
    cur = cur in edges ? edges[cur] : null;
  }
  return seen;
}

propTest(
  "followMergeChain terminates at a live case, a cycle, or null for a missing case",
  { timeout: 5_000 },
  property(mergeMap, gen.constantFrom(...IDS), async (edges, start, cx) => {
    const result = await followMergeChain(start, lookup(edges));
    const path = walk(edges, start);
    const hitsMissing = path.some((id) => !(id in edges));
    cx.collect(result === null ? "null" : edges[result] === null ? "live" : "cycle");

    // null exactly when the chain runs into a case that does not exist.
    expect(result === null, "null-iff-missing").toBe(hitsMissing);
    if (result === null) return;

    // Otherwise the answer is a real case on the chain from `start`.
    expect(result in edges, "result-exists").toBe(true);
    expect(path, "result-on-chain").toContain(result);
    // It is live, or (hand-edited data) it sits on a cycle.
    const live = edges[result] === null;
    const onCycle = walk(edges, edges[result] ?? result).includes(result) && !live;
    expect(live || onCycle, "live-or-cycle").toBe(true);
    // A live start is its own answer.
    if (edges[start] === null) expect(result, "live-start").toBe(start);
    // Following again from the answer stays put.
    expect(await followMergeChain(result, lookup(edges)), "fixed-point").toBe(result);
  }),
);
