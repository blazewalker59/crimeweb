/**
 * Follow `cases.merged_into` to the live Case at the end of the chain.
 *
 * A Merge never deletes anything (ADR-0002): the loser keeps its row, its
 * people and its id, and only `merged_into` changes. So anything that arrives
 * holding a loser's id — a person-name hit during extraction, an old link to a
 * case page — must follow the chain, or it lands on a Case that never surfaces.
 *
 * `next` returns a Case's `merged_into`, `null` for a live Case, or `undefined`
 * when the Case does not exist — in which case there is no live Case to return
 * and the result is `null`. Bounded and cycle-safe: a cycle can only come
 * from a hand-edited database, and returning the last id seen beats looping.
 */
export async function followMergeChain(
  start: string,
  next: (caseId: string) => Promise<string | null | undefined>,
  maxHops = 16,
): Promise<string | null> {
  const seen = new Set<string>();
  let current = start;
  for (let hop = 0; hop <= maxHops; hop++) {
    if (seen.has(current)) return current;
    seen.add(current);
    const target = await next(current);
    if (target === undefined) return null;
    if (target === null) return current;
    current = target;
  }
  return current;
}
