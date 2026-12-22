import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { INITIAL_STATE, deriveMetrics } from "../features/crawl-session";
import MeasuresDrawer from "./MeasuresDrawer";

// jsdom has no layout: every box reports content taller than itself.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback) {
        this.callback = callback;
      }
      observe() {
        this.callback();
      }
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("the panel and its lists can be scrolled from the keyboard", () => {
  const state = {
    ...INITIAL_STATE,
    eventLog: [{ type: "PIPELINE_EVENT", stage: "fetch", phase: "completed", detail: "/wiki/A" }],
    errors: [{ stage: "fetch", message: "timed out" }],
  };
  render(<MeasuresDrawer state={state} metrics={deriveMetrics(state)} />);
  expect(screen.getByRole("complementary", { name: "Measurements" }).getAttribute("tabindex")).toBe("0");
  for (const name of ["Pipeline stages", "Recent activity", "Recent errors"]) {
    expect(screen.getByRole("region", { name }).getAttribute("tabindex")).toBe("0");
  }
});
