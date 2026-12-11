import { describe, expect, it } from "vitest";

import { resolveAuthBaseURL } from "@/lib/auth-base-url";

describe("resolveAuthBaseURL", () => {
  it("returns the canonical string when there are no extra hosts", () => {
    expect(resolveAuthBaseURL("http://localhost:3000", undefined)).toBe("http://localhost:3000");
    expect(resolveAuthBaseURL("http://localhost:3000", " , ")).toBe("http://localhost:3000");
  });

  it("allows the canonical host plus each extra host, falling back to canonical", () => {
    expect(
      resolveAuthBaseURL(
        "https://crimeweb.blaze.red",
        "crimeweb.blazewalker59.workers.dev, CRIMEWEB.blaze.red",
      ),
    ).toEqual({
      allowedHosts: ["crimeweb.blaze.red", "crimeweb.blazewalker59.workers.dev"],
      fallback: "https://crimeweb.blaze.red",
    });
  });
});
