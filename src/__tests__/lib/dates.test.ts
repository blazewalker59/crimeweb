import { describe, expect, it } from "vitest";
import { airToday, byDay, dayHeading, formatDate } from "@/lib/dates";
import { legacyRedirect } from "@/lib/legacy-redirects";

describe("dates", () => {
  it("formats air dates as calendar dates, whatever the reader's zone", () => {
    expect(formatDate("2026-01-23")).toBe("Jan 23, 2026");
    expect(formatDate(null)).toBe("Undated");
  });

  it("heads days relative to today", () => {
    expect(dayHeading("2026-01-23", "2026-01-23")).toBe("Today");
    expect(dayHeading("2026-01-22", "2026-01-23")).toBe("Yesterday");
    expect(dayHeading("2026-01-16", "2026-01-23")).toBe("Fri, Jan 16");
    expect(dayHeading("2025-12-31", "2026-01-23")).toBe("Wed, Dec 31, 2025");
  });

  it("takes today on Eastern time", () => {
    // 03:00 UTC on the 24th is still the evening of the 23rd in New York.
    expect(airToday(new Date("2026-01-24T03:00:00Z"))).toBe("2026-01-23");
  });

  it("groups consecutive items by day, keeping order", () => {
    const rows = [
      { id: 1, releasedAt: "2026-01-23" },
      { id: 2, releasedAt: "2026-01-23" },
      { id: 3, releasedAt: "2026-01-20" },
    ];
    expect(byDay(rows).map((g) => [g.day, g.items.map((r) => r.id)])).toEqual([
      ["2026-01-23", [1, 2]],
      ["2026-01-20", [3]],
    ]);
  });
});

describe("legacyRedirect", () => {
  it.each([
    ["/stories/case_abc", "/case/case_abc"],
    ["/cases/case_abc/", "/case/case_abc"],
    ["/stories", "/"],
    ["/cases", "/"],
    ["/reel", "/"],
    ["/briefing", "/"],
    ["/broke-wide", "/"],
    ["/settings", "/"],
    ["/review", "/fix"],
    ["/merge", "/fix"],
    ["/cutting-room", "/fix"],
    ["/narration", "/fix"],
    ["/narration/case_abc", "/fix"],
  ])("%s → %s", (from, to) => {
    expect(legacyRedirect(from)).toBe(to);
  });

  it("leaves current addresses alone", () => {
    for (const p of ["/", "/case/x", "/search", "/fix", "/signin", "/api/auth/session"]) {
      expect(legacyRedirect(p)).toBeNull();
    }
  });
});
