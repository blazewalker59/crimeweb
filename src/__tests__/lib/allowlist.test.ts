import { describe, expect, it } from "vitest";
import { isAllowed, parseAllowlist } from "@/lib/allowlist";

describe("parseAllowlist", () => {
  it("splits, trims and lowercases", () => {
    expect([...parseAllowlist(" A@x.com,b@Y.com ,, ")]).toEqual(["a@x.com", "b@y.com"]);
  });

  it("is empty for a missing var", () => {
    expect(parseAllowlist(undefined).size).toBe(0);
    expect(parseAllowlist("").size).toBe(0);
  });
});

describe("isAllowed", () => {
  const list = parseAllowlist("someone@example.com");

  it("admits a listed email regardless of case", () => {
    expect(isAllowed("Someone@Example.com", list)).toBe(true);
  });

  it("rejects an unlisted email", () => {
    expect(isAllowed("other@example.com", list)).toBe(false);
  });

  // Regression: an empty list used to admit everyone. With no moderation
  // (ADR-0002) the list is the only gate, so it must fail closed.
  it("fails closed when the list is empty", () => {
    expect(isAllowed("anyone@example.com", parseAllowlist(""))).toBe(false);
  });

  it("rejects a missing email", () => {
    expect(isAllowed(null, list)).toBe(false);
    expect(isAllowed("", list)).toBe(false);
  });
});
