import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { crawlSettings } from "../crawlSettings";
import defaults from "../fixtures/defaults.json";
import sample from "./sampleData.json";
import StrategyCards from "./StrategyCards";
import { topFiveSummary, weightTotal } from "./strategyModel";

const { priority } = crawlSettings(defaults);

function show(strategy = "balanced", changed = priority) {
  const onChange = vi.fn();
  render(<StrategyCards priority={changed} defaults={priority} defaultStrategy={strategy} onChange={onChange} />);
  return onChange;
}

describe("choosing a strategy", () => {
  it("makes the clicked card the default strategy", () => {
    const onChange = show();
    expect(screen.getByRole("radio", { name: /Balanced/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: /Exploration/ }));
    expect(onChange).toHaveBeenCalledWith("scoring_cascade.default_priority_strategy", "exploration");
  });

  it("moves focus and the default with the arrow keys, and only the default is a Tab stop", () => {
    const onChange = show();
    expect(screen.getAllByRole("radio").map(({ tabIndex }) => tabIndex)).toEqual([-1, 0, -1]);
    fireEvent.keyDown(screen.getByRole("radio", { name: /Balanced/ }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith("scoring_cascade.default_priority_strategy", "exploration");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Exploration/ }));
  });

  it("states how the top five of each strategy look, and when two pick the same links", () => {
    show();
    expect(screen.getAllByText(/Top 5 of the example page: \d+ off topic, average depth/)).toHaveLength(3);
    const topFive = (weights: typeof priority.balanced_weights) =>
      topFiveSummary(sample.strategyLinks, weights, priority.nlp_bias, priority.llm_bias).labels.join("|");
    const isSame = topFive(priority.aggressive_weights) === topFive(priority.balanced_weights);
    expect(screen.queryAllByText(/Same five links as/).length > 0).toBe(isSame);
  });
});

describe("the example links", () => {
  it("draws each bar as long as its score, whatever the link's depth takes off", () => {
    show("aggressive");
    const links = within(screen.getByRole("list", { name: "Example links in aggressive order" }));
    for (const bar of links.getAllByRole("img")) {
      const [total = 0, ...parts] = (bar.getAttribute("aria-label") ?? "").match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
      expect(parts.length).toBeGreaterThan(0);
      expect(Math.abs(parts.reduce((sum, part) => sum + part, 0) - total)).toBeLessThan(0.1);
    }
    expect(screen.getByText(/longest bar/)).toBeTruthy();
  });
});

describe("the weights", () => {
  it("writes a changed weight back under the chosen strategy", () => {
    const onChange = show("aggressive");
    fireEvent.change(screen.getByLabelText("aggressive target similarity"), { target: { value: "0.8" } });
    expect(onChange).toHaveBeenCalledWith("priority.aggressive_weights", {
      ...priority.aggressive_weights,
      target_similarity: 0.8,
    });
  });

  it("resets one strategy to its default weights", () => {
    const changed = { ...priority.balanced_weights, target_similarity: 0.9 };
    const onChange = show("balanced", { ...priority, balanced_weights: changed });
    fireEvent.click(screen.getByRole("button", { name: "Reset balanced to default" }));
    expect(onChange).toHaveBeenCalledWith("priority.balanced_weights", priority.balanced_weights);
  });

  it("shows their total, that only proportions count, and what each one measures", () => {
    show();
    const total = weightTotal(priority.balanced_weights).toFixed(2);
    expect(screen.getByText(new RegExp(`add up to ${total}. Only their proportions count`))).toBeTruthy();
    expect(screen.getByText("How unlike the pages already seen it is")).toBeTruthy();
  });
});
