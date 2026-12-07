import { describe, expect, it } from "vitest";
import { followMergeChain } from "@/lib/merge-chain";

const lookup = (edges: Record<string, string | null>) => (id: string) =>
  Promise.resolve(id in edges ? edges[id] : undefined);

describe("followMergeChain", () => {
  it("returns a live case unchanged", async () => {
    expect(await followMergeChain("a", lookup({ a: null }))).toBe("a");
  });

  it("follows a merge to the survivor", async () => {
    expect(await followMergeChain("a", lookup({ a: "b", b: null }))).toBe("b");
  });

  it("follows a multi-hop chain", async () => {
    expect(await followMergeChain("a", lookup({ a: "b", b: "c", c: null }))).toBe("c");
  });

  it("returns null for a case that does not exist", async () => {
    expect(await followMergeChain("missing", lookup({}))).toBeNull();
  });

  it("returns null for a dangling pointer rather than a nonexistent id", async () => {
    expect(await followMergeChain("a", lookup({ a: "gone" }))).toBeNull();
  });

  it("terminates on a cycle", async () => {
    const result = await followMergeChain("a", lookup({ a: "b", b: "a" }));
    expect(["a", "b"]).toContain(result);
  });
});
