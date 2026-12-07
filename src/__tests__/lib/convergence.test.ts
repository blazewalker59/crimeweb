import { describe, expect, it } from "vitest";
import type { CoveragePoint } from "@/lib/convergence";
import {
  convergencesSince,
  effectivePeriod,
  humanDays,
  isPeriod,
  periodStart,
  sourceRecords,
  waves,
} from "@/lib/convergence";

let n = 0;
const pt = (caseId: string, source: string, releasedAt: string): CoveragePoint => ({
  mediaId: `mi_${++n}`,
  caseId,
  sourceId: `src_${source}`,
  sourceName: source,
  title: `${source} on ${caseId}`,
  releasedAt,
});

describe("waves", () => {
  it("keeps items within the window in one Wave", () => {
    const w = waves([pt("c", "Dateline", "2025-01-01"), pt("c", "20/20", "2025-03-01")]);
    expect(w).toHaveLength(1);
    expect(w[0].start).toBe("2025-01-01");
    expect(w[0].end).toBe("2025-03-01");
  });

  it("splits on a gap longer than the window", () => {
    // 91 days apart: the second item starts a new Wave.
    const w = waves([pt("c", "Dateline", "2025-01-01"), pt("c", "20/20", "2025-04-02")]);
    expect(w).toHaveLength(2);
    expect(w[1].revivalAfterDays).toBe(91);
    expect(w[0].revivalAfterDays).toBeNull();
  });

  it("treats exactly the window as still inside it", () => {
    const w = waves([pt("c", "Dateline", "2025-01-01"), pt("c", "20/20", "2025-04-01")]);
    expect(w).toHaveLength(1);
  });

  it("chains: each item only needs to be within the window of the previous one", () => {
    const w = waves([
      pt("c", "Dateline", "2025-01-01"),
      pt("c", "Dateline", "2025-03-15"),
      pt("c", "20/20", "2025-06-01"),
    ]);
    expect(w).toHaveLength(1);
    expect(w[0].arrivals.map((a) => a.lagDays)).toEqual([0, 151]);
  });

  it("does not depend on input order", () => {
    const a = pt("c", "Dateline", "2025-01-10");
    const b = pt("c", "20/20", "2025-01-01");
    expect(waves([a, b])[0].arrivals[0].sourceName).toBe("20/20");
  });

  it("records arrivals once per Source, with item counts and lags", () => {
    const [w] = waves([
      pt("c", "Dateline", "2025-01-01"),
      pt("c", "Dateline", "2025-01-08"),
      pt("c", "48 Hours", "2025-01-21"),
    ]);
    expect(w.arrivals).toEqual([
      expect.objectContaining({ sourceName: "Dateline", lagDays: 0, itemCount: 2 }),
      expect.objectContaining({ sourceName: "48 Hours", lagDays: 20, itemCount: 1 }),
    ]);
    expect(w.convergedAt).toBe("2025-01-21");
  });

  it("is not a Convergence when one Source covers a Case repeatedly", () => {
    // Depth within a single Source does not count, exactly as for Heat.
    const [w] = waves([
      pt("c", "The First 48", "2025-01-01"),
      pt("c", "The First 48", "2025-01-02"),
    ]);
    expect(w.convergedAt).toBeNull();
  });

  it("returns nothing for no coverage", () => {
    expect(waves([])).toEqual([]);
  });
});

describe("convergencesSince", () => {
  const points = [
    // Converged in January, then revived and converged again in December.
    pt("menendez", "Dateline", "2024-01-05"),
    pt("menendez", "20/20", "2024-01-20"),
    pt("menendez", "20/20", "2024-12-01"),
    pt("menendez", "48 Hours", "2024-12-03"),
    // Never converges: two Sources, but a year apart.
    pt("rossi", "Dateline", "2024-01-01"),
    pt("rossi", "20/20", "2025-01-15"),
    // Single Source.
    pt("solo", "Snapped", "2024-12-20"),
  ];

  it("finds every Convergence, newest first", () => {
    const all = convergencesSince(points, null);
    expect(all.map((c) => [c.caseId, c.wave.convergedAt])).toEqual([
      ["menendez", "2024-12-03"],
      ["menendez", "2024-01-20"],
    ]);
  });

  it("filters on the converged-at date, not the Wave start", () => {
    expect(convergencesSince(points, "2024-12-02")).toHaveLength(1);
    expect(convergencesSince(points, "2024-12-04")).toHaveLength(0);
  });

  it("marks a later Convergence as a Revival and keeps the Case's full history", () => {
    const [latest] = convergencesSince(points, "2024-06-01");
    expect(latest.wave.revivalAfterDays).toBe(316);
    expect(latest.allWaves).toHaveLength(2);
  });

  it("ignores Sources a year apart — that is two Waves, not a Convergence", () => {
    expect(convergencesSince(points, null).some((c) => c.caseId === "rossi")).toBe(false);
  });
});

describe("sourceRecords", () => {
  it("counts leads, follows and the median lag", () => {
    const records = sourceRecords(
      convergencesSince(
        [
          pt("a", "Dateline", "2025-01-01"),
          pt("a", "20/20", "2025-01-11"),
          pt("b", "Dateline", "2025-02-01"),
          pt("b", "20/20", "2025-02-21"),
          pt("b", "48 Hours", "2025-03-03"),
          pt("c", "48 Hours", "2025-05-01"),
          pt("c", "Dateline", "2025-05-31"),
        ],
        null,
      ),
    );
    expect(records).toEqual([
      { sourceId: "src_Dateline", sourceName: "Dateline", led: 2, followed: 1, medianLagDays: 30 },
      { sourceId: "src_48 Hours", sourceName: "48 Hours", led: 1, followed: 1, medianLagDays: 30 },
      { sourceId: "src_20/20", sourceName: "20/20", led: 0, followed: 2, medianLagDays: 15 },
    ]);
  });

  it("counts a same-day tie as a lead for both Sources", () => {
    const [x, y] = sourceRecords(
      convergencesSince([pt("k", "Dateline", "2024-11-01"), pt("k", "20/20", "2024-11-01")], null),
    );
    expect([x.led, y.led]).toEqual([1, 1]);
    expect([x.followed, y.followed]).toEqual([0, 0]);
  });

  it("is empty with no Convergences", () => {
    expect(sourceRecords([])).toEqual([]);
  });
});

describe("periods", () => {
  it("counts back from today", () => {
    expect(periodStart("30d", "2026-03-31")).toBe("2026-03-01");
    expect(periodStart("1y", "2026-12-06")).toBe("2025-12-06");
    expect(periodStart("all", "2026-12-06")).toBeNull();
  });

  it("validates search params", () => {
    expect(isPeriod("90d")).toBe(true);
    expect(isPeriod("7d")).toBe(false);
    expect(isPeriod("toString")).toBe(false);
    expect(isPeriod(undefined)).toBe(false);
  });
});

describe("humanDays", () => {
  it.each([
    [0, "same day"],
    [1, "1 day"],
    [12, "12 days"],
    [35, "5 weeks"],
    [420, "14 months"],
    [1200, "3 years"],
  ])("%i -> %s", (days, text) => {
    expect(humanDays(days)).toBe(text);
  });
});

describe("effectivePeriod", () => {
  const today = "2026-12-06";
  const wide = [pt("c", "Dateline", "2026-03-01"), pt("c", "20/20", "2026-03-10")];

  it("honours an explicit choice, even an empty one", () => {
    expect(effectivePeriod(wide, "30d", today)).toEqual({ period: "30d", fellBackFrom: null });
  });

  it("falls back from an empty default to the nearest window with content", () => {
    expect(effectivePeriod(wide, null, today)).toEqual({ period: "1y", fellBackFrom: "90d" });
    const old = [pt("o", "Dateline", "2020-01-01"), pt("o", "20/20", "2020-01-02")];
    expect(effectivePeriod(old, null, today)).toEqual({ period: "all", fellBackFrom: "90d" });
  });

  it("keeps the default when it has content, or when nothing ever converged", () => {
    const recent = [pt("r", "Dateline", "2026-11-20"), pt("r", "20/20", "2026-11-21")];
    expect(effectivePeriod(recent, null, today)).toEqual({ period: "90d", fellBackFrom: null });
    expect(effectivePeriod([], null, today)).toEqual({ period: "90d", fellBackFrom: null });
  });
});
