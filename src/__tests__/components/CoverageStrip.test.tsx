import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CoverageStrip, stripPosition } from "@/components/convergence/CoverageStrip";

const point = (id: string, sourceName: string, releasedAt: string, unconfirmed = false) => ({
  id,
  sourceName,
  title: `Episode ${id}`,
  releasedAt,
  unconfirmed,
});

describe("stripPosition", () => {
  it("maps dates linearly into the padded frame and clamps", () => {
    expect(stripPosition("2025-01-01", "2025-01-01", 5, 110)).toBeCloseTo(4.545, 2);
    expect(stripPosition("2025-04-11", "2025-01-01", 5, 110)).toBeCloseTo(95.45, 1);
    expect(stripPosition("2030-01-01", "2025-01-01", 5, 110)).toBe(100);
    expect(stripPosition("2020-01-01", "2025-01-01", 5, 110)).toBe(0);
  });
});

describe("CoverageStrip", () => {
  it("renders nothing without points", () => {
    const { container } = render(<CoverageStrip points={[]} label="empty" />);
    expect(container.firstChild).toBeNull();
  });

  it("orders lanes by first appearance, so the Lead Source is on top", () => {
    const { getByRole } = render(
      <CoverageStrip
        label="three sources"
        points={[
          point("a", "48 Hours", "2025-03-01"),
          point("b", "Dateline", "2025-01-01"),
          point("c", "20/20", "2025-02-01"),
          point("d", "Dateline", "2025-03-10"),
        ]}
      />,
    );
    const figure = getByRole("img", { name: "three sources" });
    const lanes = [...figure.querySelectorAll(".uppercase span")].map((n) => n.textContent);
    expect(lanes).toEqual(["Dateline", "20/20", "48 Hours"]);
  });

  it("draws one mark per item, hollow when unconfirmed, with a tooltip", () => {
    const { container } = render(
      <CoverageStrip
        label="x"
        points={[point("a", "Dateline", "2025-01-01"), point("b", "20/20", "2025-01-09", true)]}
      />,
    );
    const marks = [...container.querySelectorAll("span[title]")];
    expect(marks).toHaveLength(2);
    expect(marks[1].className).toContain("ring-chalk-dim");
    expect(marks[0].getAttribute("title")).toContain("Episode a");
  });

  it("places a lone mark inside the frame rather than at NaN or an edge", () => {
    const { container } = render(
      <CoverageStrip label="x" points={[point("a", "Snapped", "2025-06-01")]} />,
    );
    const left = (container.querySelector("span[title]") as HTMLElement).style.left;
    const pct = Number.parseFloat(left);
    expect(Number.isFinite(pct)).toBe(true);
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThan(100);
  });

  it("shades converged bands differently from single-source ones", () => {
    const { container } = render(
      <CoverageStrip
        label="x"
        points={[point("a", "Dateline", "2024-01-01"), point("b", "20/20", "2025-01-01")]}
        bands={[
          { start: "2024-01-01", end: "2024-01-01", converged: false },
          { start: "2025-01-01", end: "2025-01-01", converged: true },
        ]}
      />,
    );
    const bands = [...container.querySelectorAll("div[aria-hidden].rounded-sm")];
    expect(bands.map((b) => b.className.includes("bg-blood/20"))).toEqual([false, true]);
  });
});
