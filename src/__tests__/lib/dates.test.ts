import { describe, expect, it } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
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
});

/** A calendar day within a few days of 2025-12-29, so year boundaries, equal
 *  days and adjacent days all come up often. */
const DAY0 = Date.parse("2025-12-29T00:00:00Z");
const isoDay = gen
  .int({ min: 0, max: 8 })
  .map((n) => new Date(DAY0 + n * 86_400_000).toISOString().slice(0, 10));

propTest(
  "byDay partitions items into maximal same-day runs, in order",
  property(gen.array(isoDay, { maxLength: 8 }), (days, cx) => {
    const items = days.map((releasedAt, id) => ({ id, releasedAt }));
    const groups = byDay(items);
    cx.collect(groups.length < items.length ? "merged" : "all-distinct-runs");

    // Every item lands in exactly one group, in the original order.
    expect(
      groups.flatMap((g) => g.items),
      "covers-in-order",
    ).toEqual(items);
    // A group holds only its own day, and is never empty.
    for (const g of groups) {
      expect(g.items.length > 0, "non-empty").toBe(true);
      expect(new Set(g.items.map((i) => i.releasedAt)), "one-day-per-group").toEqual(
        new Set([g.day]),
      );
    }
    // Runs are maximal: neighbouring groups are different days.
    for (let i = 1; i < groups.length; i++) {
      expect(groups[i].day, "maximal-runs").not.toBe(groups[i - 1].day);
    }
  }),
);

propTest(
  "dayHeading names today and yesterday, and dates the rest with the year when it differs",
  property(isoDay, isoDay, (day, today, cx) => {
    const heading = dayHeading(day, today);
    const diff = (Date.parse(today) - Date.parse(day)) / 86_400_000;
    cx.collect(diff === 0 ? "today" : diff === 1 ? "yesterday" : "dated");

    expect(heading === "Today", "today-iff-same-day").toBe(diff === 0);
    expect(heading === "Yesterday", "yesterday-iff-one-before").toBe(diff === 1);
    if (diff !== 0 && diff !== 1) {
      expect(heading, "dated").toMatch(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}(, \d{4})?$/);
      expect(heading.endsWith(`, ${day.slice(0, 4)}`), "year-iff-other-year").toBe(
        day.slice(0, 4) !== today.slice(0, 4),
      );
    }
  }),
);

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
