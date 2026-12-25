import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { deriveMetrics, INITIAL_STATE, type CrawlState } from "../features/crawl-session";
import { FakeResizeObserver } from "../test/FakeResizeObserver";
import { sketch } from "../test/sketch";
import MeasuresDrawer from "./MeasuresDrawer";

// jsdom has no layout: every box reports content taller than itself.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("the panel and its lists can be scrolled from the keyboard", () => {
  const state = sketch<CrawlState>({
    ...INITIAL_STATE,
    eventLog: [{ type: "PIPELINE_EVENT", stage: "request", phase: "completed", detail: "/wiki/A" }],
    errors: [{ stage: "fetch", error_message: "timed out" }],
  });
  render(<MeasuresDrawer state={state} metrics={deriveMetrics(state)} />);
  expect(screen.getByRole("complementary", { name: "Measurements" }).getAttribute("tabindex")).toBe("0");
  for (const name of ["Pipeline stages", "Recent activity", "Recent errors"]) {
    expect(screen.getByRole("region", { name }).getAttribute("tabindex")).toBe("0");
  }
});
