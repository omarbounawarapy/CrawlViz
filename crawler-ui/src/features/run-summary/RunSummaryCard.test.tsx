import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { crawlReducer, deriveMetrics, INITIAL_STATE } from "../crawl-session";
import { RunSummaryCard, type RunSummaryCardProps } from "./RunSummaryCard";

afterEach(cleanup);

const page = (id: string, state: string) => ({
  type: "NODE_ADDED",
  node: { node_id: id, url: `https://x.org/wiki/${id}`, state, depth: 1, parent_id: null },
});
const scored = (id: string, priority: number) => ({ type: "NODE_SCORED_DETAIL", node_id: id, priority });
const llm = {
  type: "SUBSYSTEM_STATUS",
  entry: { subsystem: "llm", state: "ready", facts: { calls: 12, input_tokens: 900, output_tokens: 100 } },
};
const stopped = { type: "CRAWL_STOPPED", reason: "MAX_NODES_REACHED", duration: 65, metrics: {} };

/** The state as the crawl's messages leave it, which is also how a recorded run gets there. */
function show(events: { type: string }[]) {
  const state = events.reduce<unknown>(
    (before, event) => crawlReducer(before, event),
    INITIAL_STATE,
  ) as RunSummaryCardProps["state"];
  const metrics = deriveMetrics(state) as RunSummaryCardProps["metrics"];
  const onSelectPage = vi.fn();
  const view = render(<RunSummaryCard state={state} metrics={metrics} onSelectPage={onSelectPage} />);
  return { ...view, onSelectPage };
}

describe("the summary of a crawl that ended", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const events = [
    ...ids.map((id) => page(id, "EXPANDED")),
    page("found", "CREATED"),
    ...ids.map((id, index) => scored(id, index / 10)),
    scored("found", 0.99),
    llm,
    stopped,
  ];

  it("shows the figures and why the crawl ended", async () => {
    const { container } = show(events);
    expect(container.textContent).toMatch(/Finished: /);
    expect(container.textContent).toMatch(/6 of 7 found/);
    expect(container.textContent).toMatch(/LLM calls12/);
    expect(container.textContent).toMatch(/1m 05s/);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("starts folded on a small screen, where it would push the graph away", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { container } = show(events);
    vi.unstubAllGlobals();
    expect(container.querySelector("details")?.open).toBe(false);
  });

  it("lists the five best fetched pages, best first, and opens one", () => {
    const { onSelectPage } = show(events);
    const buttons = within(screen.getByRole("list")).getAllByRole("button");
    expect(buttons.map((button) => button.title.slice(-1))).toEqual(["f", "e", "d", "c", "b"]);
    const [best] = buttons;
    if (best) fireEvent.click(best);
    expect(onSelectPage).toHaveBeenCalledWith(expect.objectContaining({ node_id: "f" }));
  });

  it("says so when no page has a priority", () => {
    show([page("a", "FETCHED"), stopped]);
    expect(screen.getByText(/no best page/)).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  describe("when the crawl ran out of links", () => {
    const ranOut = { ...stopped, reason: "FRONTIER_EXHAUSTED" };
    const found = {
      type: "NODE_ADDED",
      node: { node_id: "b", url: "https://x.org/b", state: "CREATED", depth: 1, parent_id: "a" },
    };

    it("says the start page held no link, and what to check", () => {
      show([page("a", "FETCHED"), ranOut]);
      expect(screen.getByText(/held no link to follow.*link XPath/)).toBeTruthy();
    });

    it("says the start page could not be fetched", () => {
      show([page("a", "CREATED"), ranOut]);
      expect(screen.getByText(/start page could not be fetched/)).toBeTruthy();
    });

    it("blames nothing on the start page when it led to others", () => {
      show([page("a", "FETCHED"), found, ranOut]);
      expect(screen.queryByText(/start page/)).toBeNull();
      expect(screen.getByText(/no best page/)).toBeTruthy();
    });
  });
});
