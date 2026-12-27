import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SpiderLoader from "./SpiderLoader";

afterEach(() => {
  vi.useRealTimers();
});

function show(isDone = false) {
  const handlers = { onSkip: vi.fn(), onExit: vi.fn() };
  const page = (hasLoader: boolean) => (
    <>
      <main>
        <button type="button">Behind</button>
      </main>
      {hasLoader ? <SpiderLoader progress={0.2} isDone={isDone} {...handlers} /> : null}
    </>
  );
  const { rerender } = render(page(false));
  screen.getByRole("button", { name: "Behind" }).focus();
  rerender(page(true));
  return {
    ...handlers,
    leave: () => {
      rerender(page(false));
    },
  };
}

const skipButton = () => screen.getByRole("button", { name: "Skip" });

describe("start screen", () => {
  it("is skipped once by its button, by Escape and by a click anywhere on it", () => {
    const { onSkip } = show();
    fireEvent.click(skipButton());
    expect(onSkip).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSkip).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("status", { name: "Loading CrawlViz" }));
    expect(onSkip).toHaveBeenCalledTimes(3);
  });

  it("takes focus while it covers the page, and gives both back", () => {
    const { leave } = show();
    expect(document.activeElement).toBe(skipButton());
    expect(document.querySelector("main")?.inert).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    leave();
    expect(document.querySelector("main")?.inert).toBe(false);
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement?.textContent).toBe("Behind");
  });

  it("says it is ready, and leaves after a beat", () => {
    vi.useFakeTimers();
    const { onExit } = show(true);
    expect(screen.getByText("Ready.")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(onExit).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
