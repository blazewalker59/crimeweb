import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SEED } from "../_fixtures/seed";
import type { ReaderState, TellingRow } from "@/lib/story";
import { Redacted } from "@/components/noir/Redacted";
import { Pips, TitleCard } from "@/components/noir/StoryCard";
import { ChapterList } from "@/components/story/ChapterList";
import { WatchOrder } from "@/components/story/WatchOrder";
import { waves } from "@/lib/convergence";
import { buildStory } from "@/lib/story";

const build = (
  tellings: Array<TellingRow>,
  title: string,
  people: Array<{ name: string; role: string }>,
  reader: Partial<ReaderState> = {},
) =>
  buildStory({
    case: {
      id: "c",
      displayTitle: title,
      summary: null,
      location: null,
      occurredYear: null,
      isProvisional: false,
    },
    people,
    tellings,
    waves: waves(
      tellings.map((t) => ({
        mediaId: t.mediaId,
        caseId: "c",
        sourceId: t.sourceName,
        sourceName: t.sourceName,
        title: t.title,
        releasedAt: t.releasedAt!,
      })),
    ),
    reader: { watched: new Set(), following: null, shield: true, ...reader },
  });

describe("<Redacted>", () => {
  it("renders a seal with no text, announced as sealed", () => {
    const { container } = render(
      <p>
        <Redacted value={[{ text: "the shocking " }, { sealed: 11 }, { text: "." }]} />
      </p>,
    );
    expect(container.textContent).toBe("the shocking .");
    expect(screen.getByRole("img", { name: "sealed by the spoiler shield" })).toBeTruthy();
  });

  it("marks what the shield would have hidden when it's down", () => {
    render(<Redacted value={[{ revealed: "guilty plea" }]} />);
    const mark = screen.getByText("guilty plea");
    expect(mark.tagName).toBe("MARK");
  });
});

describe("<ChapterList>", () => {
  const idaho = (reader: Partial<ReaderState> = {}) =>
    build(
      SEED.idaho,
      "University of Idaho killings",
      [{ name: "Bryan Kohberger", role: "perpetrator" }],
      reader,
    );

  it("shows sealed chapters without their names, narration or outcome", () => {
    const { container } = render(<ChapterList story={idaho()} />);
    expect(container.textContent).not.toMatch(/guilty|Kohberger|The Verdict/);
    expect(
      screen.getAllByText("What happens here is sealed until you’ve watched what comes before it."),
    ).toHaveLength(4);
  });

  it("credits only the programmes the reader actually watched", () => {
    const watched = new Set([SEED.idaho.find((t) => t.sourceName === "Dateline")!.mediaId]);
    render(<ChapterList story={idaho({ watched })} />);
    expect(screen.getAllByText("Seen · Dateline · also told by 20/20")).toHaveLength(3);
  });

  it("says so when no programme has told the ending", () => {
    render(
      <ChapterList story={build(SEED.krug, "Murder of Kristil Krug", [], { shield: false })} />,
    );
    expect(screen.getByText(/No programme has told the ending\./)).toBeTruthy();
    expect(screen.getAllByText("Untold")).toHaveLength(3);
  });
});

describe("<WatchOrder>", () => {
  it("numbers the path, leaves alternates unnumbered, and toggles watched", () => {
    const story = build(SEED.read, "Death of John O'Keefe", [
      { name: "Karen Read", role: "suspect" },
    ]);
    const onWatched = vi.fn();
    const { container } = render(<WatchOrder story={story} busy={null} onWatched={onWatched} />);
    const steps = [...container.querySelectorAll("li > div[aria-hidden]")].map(
      (n) => n.textContent,
    );
    expect(steps).toEqual(["1", "2", "·"]);
    expect(screen.getByText(/Alternate angle/)).toBeTruthy();
    expect(container.textContent).not.toMatch(/Karen/);

    fireEvent.click(screen.getAllByRole("button", { name: "Mark watched" })[0]);
    expect(onWatched).toHaveBeenCalledWith(story.order[0].mediaId, true);
  });
});

describe("<Pips> and <TitleCard>", () => {
  it("announces progress in words", () => {
    render(<Pips pips={["seen", "seen", "told", "untold"]} />);
    expect(screen.getByRole("img", { name: "2 of 4 chapters seen" })).toBeTruthy();
  });

  it("keeps the ghost year out of the accessibility tree", () => {
    const { container } = render(<TitleCard id="x" title="Menendez killings" year="1989" />);
    expect(container.querySelector(".art-year")?.getAttribute("aria-hidden")).toBe("true");
  });
});
