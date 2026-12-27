import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { crawlSettings } from "../crawlSettings";
import defaults from "../fixtures/defaults.json";
import BackoffChart from "./BackoffChart";
import CascadeFunnel from "./CascadeFunnel";
import ClusterExample from "./ClusterExample";
import ContextExample from "./ContextExample";
import CostReadout from "./CostReadout";
import FetchExplainers from "./FetchExplainers";
import TopKExample from "./TopKExample";

const settings = crawlSettings(defaults);
const said = () => screen.getByRole("status").textContent;

describe("cascade picture", () => {
  const CASCADE = {
    low_threshold: 0.2,
    high_threshold: 0.75,
    high_score_llm_fraction: 0.3,
    low_score_sample_fraction: 0.1,
    high_score_random_fraction: 0.25,
    percentile_bucketing: false,
    percentile_min_links: 10,
    max_llm_links_per_node: 50,
    llm_batch_size: null,
    low_percentile: 20,
    high_percentile: 75,
  };

  it("states what happens to the example page, and follows the cut-offs", () => {
    const { rerender } = render(<CascadeFunnel cfg={CASCADE} />);
    expect(said()).toBe("Of 40 links: 7 dropped, 27 sent to the LLM, 6 trusted without one.");
    expect(screen.getByText("Middle band: always to the LLM")).toBeTruthy();
    rerender(<CascadeFunnel cfg={{ ...CASCADE, low_threshold: 0.5, high_threshold: 0.51 }} />);
    expect(said()).toContain("20 dropped");
  });

  it("mentions the per-page cap when it bites", () => {
    render(<CascadeFunnel cfg={{ ...CASCADE, max_llm_links_per_node: 12 }} />);
    expect(said()).toContain("15 more were held back");
    expect(screen.getByText(/The cap of 12 links per page keeps only the best-scored of the 27/)).toBeTruthy();
  });
});

describe("cost estimate", () => {
  const { scoring_cascade: cascade, nlp, llm, prompts } = settings;

  it("gives tokens for a whole crawl, and dollars only once a price is typed", () => {
    render(<CostReadout cascade={cascade} nlp={nlp} llm={llm} prompts={prompts} priced />);
    expect(screen.getByText(/about four characters of English text/)).toBeTruthy();
    expect(screen.getByText(/and about [\d,]+ tokens\.$/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Price per million/), { target: { value: "2" } });
    expect(screen.getByText(/about \$\d+\.\d\d at the price you typed/)).toBeTruthy();
  });
});

describe("fetch pictures", () => {
  it("says it reads the draft, and gives the time a 100-page crawl takes", () => {
    render(<FetchExplainers cfg={settings.fetch} workers={4} maxRetries={3} onChange={vi.fn()} />);
    expect(screen.getByText(/Uses your draft, including values you have not saved yet/)).toBeTruthy();
    expect(screen.getByText(/A crawl of 100 pages takes at least [\d.]+ minutes at this pace/)).toBeTruthy();
  });

  it("reports the longest wait, and can leave the 429 replies out", () => {
    render(<BackoffChart cfg={settings.fetch} />);
    const { min_delay: delay, backoff_max: backoff, jitter_max: jitter } = settings.fetch;
    expect(said()).toContain(`The longest a request waits is ${String(delay + backoff + jitter)} s`);
    const burst = screen.getByRole("button", { name: /answers 429/ });
    fireEvent.click(burst);
    expect(burst.getAttribute("aria-pressed")).toBe("false");
  });

  it("moves the minimum delay from its handle, a tenth of a second per arrow key", () => {
    const onMinDelay = vi.fn();
    render(<BackoffChart cfg={{ ...settings.fetch, min_delay: 1 }} onMinDelay={onMinDelay} />);
    const handle = screen.getByRole("slider", { name: "Minimum delay between requests" });
    expect(handle.getAttribute("aria-valuenow")).toBe("1");
    for (const key of ["ArrowUp", "PageDown", "Home", "End"]) fireEvent.keyDown(handle, { key });
    expect(onMinDelay.mock.calls).toEqual([[1.1], [0], [0], [10]]);
  });

  it("has no handle without a way to change the value", () => {
    render(<BackoffChart cfg={settings.fetch} />);
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

describe("NLP examples", () => {
  it("averages the closest reference texts", () => {
    render(<TopKExample k={2} />);
    expect(said()).toContain("scores 0.78, the average of its 2 closest matches");
  });

  it("counts the clusters", () => {
    render(<ClusterExample eps={0.3} minSamples={2} />);
    expect(said()).toMatch(/2 clusters and 0 stray/);
  });

  it("warns when the link's own text is cut off", () => {
    render(<ContextExample length={10} />);
    expect(said()).toContain("too few for the link text");
  });
});
