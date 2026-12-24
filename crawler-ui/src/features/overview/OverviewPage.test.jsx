import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { INITIAL_STATE, deriveMetrics } from "../crawl-session";
import { OverviewPage } from ".";

const FACTS = {
  calls: 7,
  budget_calls: 20,
  calls_refused: 2,
  cache_hits: 3,
  input_tokens: 900,
  output_tokens: 100,
  estimated_cost_usd: null,
};
const show = (llm) => {
  const state = { ...INITIAL_STATE, subsystems: { llm } };
  render(<OverviewPage state={state} metrics={deriveMetrics(state)} />);
};
const valuesOf = (label) => screen.getByText(label).parentElement.textContent;

describe("OverviewPage", () => {
  it("shows the calls of the budget, the tokens and the cache hits of the LLM", () => {
    show({ state: "ready", facts: FACTS });
    expect(valuesOf("LLM calls")).toMatch(/7.*of 20 allowed, 2 refused at the cap/);
    expect(valuesOf("LLM tokens")).toMatch(/1,000 tokens.*900 tokens in, 100 tokens out/);
    expect(valuesOf("Answers from the cache")).toMatch(/3/);
    expect(screen.queryByText("LLM cost")).toBeNull();
  });

  it("shows no LLM figures for a crawl that uses none", () => {
    show({ state: "off", facts: FACTS });
    expect(screen.queryByText("LLM calls")).toBeNull();
  });
});
