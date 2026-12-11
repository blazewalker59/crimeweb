import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnAir } from "@/components/OnAir";
import { airToday } from "@/lib/dates";

/** The on-air dot, against a fake "today". */
describe("OnAir", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows for an episode that aired today, Eastern time", () => {
    // 02:30 UTC on the 24th is still Friday the 23rd in New York.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-24T02:30:00Z"));
    const today = airToday();
    expect(today).toBe("2026-01-23");

    const { container, getByTitle } = render(<OnAir releasedAt="2026-01-23" today={today} />);
    expect(getByTitle("Aired today, US Eastern")).toBeTruthy();
    expect(container.querySelector(".onair")?.textContent).toBe("Aired tonight");
  });

  it("shows nothing for yesterday's or tomorrow's episodes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-23T15:00:00Z"));
    const today = airToday();
    for (const day of ["2026-01-22", "2026-01-24"]) {
      const { container } = render(<OnAir releasedAt={day} today={today} />);
      expect(container.innerHTML).toBe("");
    }
  });
});
