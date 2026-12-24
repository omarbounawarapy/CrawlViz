import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../../shared/api";
import { axeViolations } from "../../test/axe";
import type { LlmCall, ScoreExplanation } from "./scoreExplanation";
import type { CrawlSource } from "./pageRecord";
import { WhyTab } from "./WhyTab";

vi.mock("../../shared/api", async (original) => ({ ...(await original<object>()), request: vi.fn() }));

const PAGE = { node_id: "7", url: "https://x.org/a" };
const CALL: LlmCall = {
  provider: "groq",
  model: "llama",
  started_at: "2026-10-01T10:00:00Z",
  latency_ms: 1500,
  attempts: 2,
  input_tokens: 900,
  output_tokens: 80,
  cost_usd: null,
  cache_hit: false,
  outcome: "ok",
  prompt_hash: "abc",
  rendered_prompt: "Score these: <img src=x onerror=alert(1)>",
  raw_reply: '{"results": []}',
};
const EXPLANATION: ScoreExplanation = {
  ...PAGE,
  parent_id: "1",
  step: "sent_to_llm",
  nlp_score: 0.18,
  nlp_signals: {},
  llm_score: 91,
  priority: 0.4,
  priority_strategy: "balanced",
  cascade: {
    percentile_bucketing: true,
    low_threshold: 0.2,
    high_threshold: 0.75,
    low_percentile: 20,
    high_percentile: 75,
    percentile_min_links: 10,
    high_score_llm_fraction: 0.3,
    low_score_sample_fraction: 0.01,
    max_llm_links_per_node: 60,
  },
  llm_call: CALL,
};

const CRAWL_IDS = { live: "live-1", recorded: "wiki 1" };
const RECORDED: CrawlSource = { kind: "recorded", runId: CRAWL_IDS.recorded };

const serve = (explanation: Partial<ScoreExplanation>, liveId: string | null = CRAWL_IDS.live) => {
  vi.mocked(request).mockImplementation((_method, path) =>
    Promise.resolve(path === "/api/v2/status" ? { crawl_id: liveId } : { ...EXPLANATION, ...explanation }),
  );
};
const why = (source: CrawlSource) => render(<WhyTab page={PAGE} source={source} />);

describe("WhyTab", () => {
  beforeEach(() => {
    serve({});
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("says what decided the score and shows the prompt as text, never as HTML", async () => {
    const { container } = why(RECORDED);
    expect(await screen.findByText(/The LLM's rating decided this score/)).toBeTruthy();
    expect(screen.getByText("llama (groq)")).toBeTruthy();
    expect(screen.getByText(CALL.rendered_prompt ?? "")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(/Lowest 20% of a page's links/)).toBeTruthy();
    expect(vi.mocked(request).mock.calls[0]?.[1]).toBe("/api/v2/runs/wiki%201/nodes/7/explanation");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("asks the backend which crawl is live", async () => {
    why({ kind: "live" });
    await screen.findByText(/The LLM's rating/);
    expect(vi.mocked(request).mock.lastCall?.[1]).toBe("/api/v2/runs/live-1/nodes/7/explanation");
  });

  it("never explains a page of another crawl that has the same number", async () => {
    serve({ url: "https://other.org/" });
    why({ kind: "live" });
    expect(await screen.findByText(/no longer holds this crawl/)).toBeTruthy();
  });

  it("says that an offline score is made up", async () => {
    serve({ llm_call: { ...CALL, provider: "offline", model: "scripted answers" } });
    why(RECORDED);
    expect(await screen.findByText(/a script made up the score/)).toBeTruthy();
    expect(screen.queryByText("Tokens")).toBeNull();
  });

  it("explains a page that was followed without the LLM, and a seed page", async () => {
    serve({ step: "trusted_without_llm", llm_score: null, llm_call: null });
    const { unmount } = why(RECORDED);
    expect(await screen.findByText(/Followed on its NLP score, 18 of 100/)).toBeTruthy();
    expect(screen.queryByText("What the LLM was asked")).toBeNull();
    unmount();
    serve({ step: "seed", parent_id: null, llm_call: null });
    why(RECORDED);
    expect(await screen.findByText(/The crawl started from this page/)).toBeTruthy();
  });

  it("does not ask for the sample crawl, and shows why a request failed", async () => {
    const { unmount } = why({ kind: "sample" });
    expect(screen.getByText(/This is the sample crawl/)).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
    unmount();
    vi.mocked(request).mockRejectedValue(new Error("This run recorded no events."));
    why(RECORDED);
    expect((await screen.findByRole("alert")).textContent).toMatch(/This run recorded no events/);
  });
});
