import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Landing from "./Landing";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function show() {
  const onEnter = vi.fn();
  render(<Landing onEnter={onEnter} />);
  return onEnter;
}

describe("landing page", () => {
  it("opens the graph, with the sample when that was asked for", () => {
    const onEnter = show();
    const [open] = screen.getAllByRole("link", { name: "Open the graph" });
    if (!open) throw new Error("no link to the graph");
    fireEvent.click(open);
    expect(onEnter).toHaveBeenCalledWith("/graph");
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("link", { name: "Load a sample replay" }));
    expect(window.location.search).toBe("?demo");
    expect(onEnter).toHaveBeenCalledTimes(2);
  });

  it("leaves a click that asks for a new tab to the browser", () => {
    const onEnter = show();
    const sample = screen.getByRole("link", { name: "Load a sample replay" });
    expect(sample.getAttribute("href")).toBe("?demo#/graph");
    const click = createEvent.click(sample, { ctrlKey: true });
    // jsdom cannot open a tab, so the click ends here.
    let wasTaken = true;
    window.addEventListener(
      "click",
      (event) => {
        wasTaken = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    fireEvent(sample, click);
    expect(wasTaken).toBe(false);
    expect(onEnter).not.toHaveBeenCalled();
  });

  it("moves to a section, and focus with it, without leaving the page", () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    show();
    fireEvent.click(screen.getByRole("link", { name: "Evidence" }));
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    expect(document.activeElement?.id).toBe("evidence");
    expect(window.location.hash).toBe("");
  });
});
