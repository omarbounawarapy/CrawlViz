import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "../../test/axe";
import type { SubsystemEntry, SubsystemName, SubsystemState } from "../crawl-session";
import { HealthStrip } from "./HealthStrip";

function entry(
  subsystem: SubsystemName,
  state: SubsystemState,
  reason: string | null = null,
  facts: Record<string, unknown> = {},
): SubsystemEntry {
  return { subsystem, state, reason, since: 0, retry_at: null, facts };
}

const LLM_FACTS = {
  calls: 12,
  budget_calls: 100,
  calls_refused: 0,
  cache_hits: 3,
  outcomes: { ok: 3, not_recorded: 2 },
  input_tokens: 3000,
  output_tokens: 400,
  estimated_cost_usd: 0.0123,
};

describe("HealthStrip", () => {
  it("shows nothing before any part has reported", () => {
    const { container } = render(<HealthStrip subsystems={{ fetch: entry("fetch", "off") }} running />);
    expect(container.textContent).toBe("");
  });

  it("names each part with its state in words, in a fixed order", () => {
    render(
      <HealthStrip subsystems={{ fetch: entry("fetch", "ready"), embedder: entry("embedder", "ready") }} running />,
    );
    const items = within(screen.getByRole("region", { name: "Crawl health" })).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Embedding modelReady", "FetchingReady"]);
  });

  it("says what happened, what to do and when it tries again", () => {
    const waiting = { ...entry("fetch", "waiting", "rate_limited"), retry_at: 1_800_000_000 };
    render(<HealthStrip subsystems={{ fetch: waiting }} running />);
    // A wait passes by itself, so it is shown and not announced.
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByRole("region").textContent).toMatch(
      /A site asked the crawler to slow down\..*goes on by itself.*Tries again at .+\./,
    );
  });

  it("explains a reason it does not know instead of showing the code", () => {
    render(<HealthStrip subsystems={{ export: entry("export", "failed", "new_code") }} running />);
    expect(screen.getByRole("status").textContent).toMatch(/does not know/);
    expect(screen.queryByText(/new_code/)).toBeNull();
  });

  it("shows calls, tokens, cache hits and cost of the LLM", () => {
    render(<HealthStrip subsystems={{ llm: entry("llm", "ready", null, LLM_FACTS) }} running />);
    expect(
      screen.getByText(
        /12 of 100 LLM calls · 3,400 tokens · 3 from cache · 2 without a recorded answer · \$0\.0123 \(estimate\)/,
      ),
    ).toBeTruthy();
  });

  it("shows tokens and cost beside their limits", () => {
    const facts = { ...LLM_FACTS, budget_tokens: 5000, budget_cost_usd: 0.25 };
    render(<HealthStrip subsystems={{ llm: entry("llm", "ready", null, facts) }} running />);
    expect(screen.getByText(/3,400 of 5,000 tokens .* \$0\.0123 of \$0\.25 \(estimate\)/)).toBeTruthy();
  });

  it("announces that LLM calls are not saved, in words that stay the same as more are lost", () => {
    const lost = (count: number) => ({ llm: entry("llm", "ready", null, { ...LLM_FACTS, unsaved_records: count }) });
    const { rerender } = render(<HealthStrip subsystems={lost(1)} running />);
    const said = screen.getByRole("status").textContent;
    expect(said).toMatch(/Some LLM calls could not be saved.*free disk space/);

    rerender(<HealthStrip subsystems={lost(2)} running />);
    expect(screen.getByRole("status").textContent).toBe(said);
  });

  it("keeps failures and the LLM use after the crawl, and drops the rest", () => {
    const subsystems = {
      embedder: entry("embedder", "failed", "model_missing"),
      fetch: entry("fetch", "waiting", "rate_limited"),
      llm: entry("llm", "ready", null, { ...LLM_FACTS, budget_calls: null, estimated_cost_usd: null }),
    };
    render(<HealthStrip subsystems={subsystems} running={false} />);
    expect(screen.getByText(/make model/)).toBeTruthy();
    expect(screen.queryByText("Fetching")).toBeNull();
    expect(screen.getByText(/12 LLM calls · 3,400 tokens · 3 from cache · 2 without a recorded answer$/)).toBeTruthy();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <HealthStrip
        subsystems={{
          embedder: entry("embedder", "starting", "loading_model"),
          llm: entry("llm", "ready", null, LLM_FACTS),
          export: entry("export", "failed", "write_failed"),
        }}
        running
      />,
    );
    expect(await axeViolations(container)).toEqual([]);
  });

  it("says how the crawl runs, also once every part is done", () => {
    render(<HealthStrip subsystems={{}} running={false} mode="Offline, scripted scores" />);
    expect(screen.getByRole("region", { name: "Crawl health" }).textContent).toBe("Offline, scripted scores");
  });
});
