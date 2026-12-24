import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { deriveMetrics, INITIAL_STATE, type CrawlState, type LlmFacts, type SubsystemState } from "../crawl-session";
import { OverviewPanel } from ".";
import { pagesReaching } from "./measures";

const FACTS: LlmFacts = {
  provider: "openrouter",
  model: "a-model",
  calls: 7,
  budget_calls: 20,
  calls_refused: 2,
  cache_hits: 3,
  failed_calls: 0,
  input_tokens: 900,
  output_tokens: 100,
  estimated_cost_usd: null,
};

const withLlm = (llmState: SubsystemState): Partial<CrawlState> => ({
  subsystems: {
    llm: { subsystem: "llm", state: llmState, reason: null, since: 0, retry_at: null, facts: FACTS },
  },
});

function show(changes: Partial<CrawlState>) {
  const state = { ...INITIAL_STATE, ...changes };
  render(<OverviewPanel state={state} metrics={deriveMetrics(state)} />);
}

const measureOf = (label: string) => screen.getByText(label).parentElement?.textContent;

describe("OverviewPanel", () => {
  it("shows the calls of the budget, the tokens and the cache hits of the LLM", () => {
    show(withLlm("ready"));
    expect(measureOf("LLM calls")).toMatch(/7.*of 20 allowed, 2 refused at the cap/);
    expect(measureOf("LLM tokens")).toMatch(/1,000 tokens.*900 tokens in, 100 tokens out/);
    expect(measureOf("Answers from the cache")).toMatch(/3/);
    expect(screen.queryByText("LLM cost")).toBeNull();
  });

  it("shows no LLM figures for a crawl that uses none", () => {
    show(withLlm("off"));
    expect(screen.queryByText("LLM calls")).toBeNull();
  });

  it("names the stage with the longest average, and none before anything was timed", () => {
    const stat = { started: 1, completed: 1, failed: 0, queue_size: 0, last_duration_ms: 5 };
    const timed = (average: number) => ({ ...stat, avg_duration_ms: average, _totalDuration: average, _samples: 1 });
    show({ pipelineStats: { request: timed(340), scoring: timed(1200) } });
    expect(measureOf("Slowest stage")).toMatch(/Scoring.*average 1\.2s/);
  });

  it("has no slowest stage before anything was timed", () => {
    show({});
    expect(measureOf("Slowest stage")).toMatch(/Not enough data yet/);
  });
});

describe("pagesReaching", () => {
  it("counts a page at every stage it passed", () => {
    const stateCounts = { CREATED: 4, FETCHED: 0, FILTERED: 0, SCORED: 3, EXPANDED: 2 };
    expect(pagesReaching({ stateCounts }).map(({ pages }) => pages)).toEqual([9, 5, 5, 5, 2]);
  });
});
