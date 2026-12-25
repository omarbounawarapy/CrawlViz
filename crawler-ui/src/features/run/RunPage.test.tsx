import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { loadSettings } from "../config";
import { deriveMetrics, INITIAL_STATE } from "../crawl-session";
import { fetchRunMode } from "../run-mode";
import { fetchRunInputs, rerunCrawl, type RunSummary } from "../runs";
import * as api from "./api";
import RunPage, { type RunPageProps } from "./RunPage";

vi.mock("./api");
vi.mock("../run-mode/api");
vi.mock("../runs/api");
vi.mock("../config/loadSettings");

const RUN: RunSummary = {
  run_id: "wiki-1",
  blueprint_name: "wiki",
  topic: null,
  started_at: 1_790_000_000,
  mode: "live",
  model: "m",
  rerun_of: null,
  pages_found: 10,
  pages_fetched: 4,
  pages_expanded: 2,
  llm_calls: 1,
  input_tokens: 900,
  output_tokens: 100,
  duration_seconds: 12.5,
  end_reason: "MAX_NODES_REACHED",
  recording: false,
  size_bytes: 10,
  problem: null,
};
const INPUTS = { run_id: "wiki-1", blueprint: {}, overrides: {}, seed: 11, recorded_answers: 0 };

const listed = (file: string, topic: string | null = null) => ({ file, name: file.replace(".json", ""), topic });
const pending = () => new Promise<never>(() => undefined);
const startButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Start crawl" });

function serve(blueprints = [listed("alpha.json")], content = {}) {
  vi.mocked(api.fetchBlueprints).mockResolvedValue({ blueprints });
  vi.mocked(api.fetchTemplate).mockResolvedValue({ content });
  vi.mocked(api.fetchCrawlStatus).mockResolvedValue({ running: false });
}

function show(props: Partial<RunPageProps> = {}) {
  return render(
    <RunPage
      onNavigate={vi.fn()}
      state={INITIAL_STATE}
      metrics={deriveMetrics(INITIAL_STATE)}
      onStarted={vi.fn()}
      onUserStopped={vi.fn()}
      repeat={null}
      onRepeatDropped={vi.fn()}
      {...props}
    />,
  );
}

describe("RunPage", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(api.checkCrawlStart).mockImplementation(pending);
    vi.mocked(loadSettings).mockImplementation(pending);
    vi.mocked(fetchRunMode).mockImplementation(pending);
    serve();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("cancels its loads when it leaves the screen, so a late reply sets no state", () => {
    vi.mocked(api.fetchBlueprints).mockImplementation(pending);
    vi.mocked(api.fetchCrawlStatus).mockImplementation(pending);

    show().unmount();

    expect(vi.mocked(api.fetchBlueprints).mock.lastCall?.[0]?.aborted).toBe(true);
    expect(vi.mocked(api.fetchCrawlStatus).mock.lastCall?.[0]?.aborted).toBe(true);
  });

  it("lists the blueprints and loads the first one", async () => {
    serve([listed("alpha.json"), listed("beta.json", "tides")]);
    show();
    expect(await screen.findByRole("option", { name: "beta: tides" })).toBeTruthy();
    await waitFor(() => {
      expect(api.fetchTemplate).toHaveBeenCalledWith("alpha.json", expect.any(AbortSignal));
    });
  });

  it("shows what the blueprint will do", async () => {
    serve(undefined, {
      target_topic: "tides",
      domains: { "a.test": {}, "b.test": {} },
      stop_conditions: { max_nodes: 1, max_depth: 0 },
    });
    show();
    const preview = await screen.findByRole("region", { name: "What this will run" });
    expect(preview.textContent).toMatch(/tides.*Stops after1 page.*0 links from a seed.*Seed domains2/);
  });

  it("remembers the chosen blueprint for the next visit", async () => {
    serve([listed("alpha.json"), listed("beta.json")]);
    const { unmount } = show();
    await screen.findByRole("option", { name: "beta" });
    fireEvent.change(screen.getByLabelText("Blueprint"), { target: { value: "beta.json" } });
    unmount();
    show();

    await screen.findByRole("option", { name: "beta" });
    expect(screen.getByLabelText<HTMLSelectElement>("Blueprint").value).toBe("beta.json");
  });

  it("warns before the start of a crawl larger than the safe defaults, and says what would refuse it", async () => {
    vi.mocked(api.checkCrawlStart).mockResolvedValue({
      limits: [
        { name: "max_nodes", value: 120000, safe_value: 500 },
        { name: "max_depth", value: 5, safe_value: 5 },
      ],
      llm_call_limit: null,
      llm_token_limit: null,
      llm_cost_limit_usd: null,
      problems: ["No groq API key is saved. Add one on the Configuration page."],
    });
    show();

    const warnings = await screen.findByRole("region", { name: "Before you start" });
    expect(warnings.textContent).toMatch(/Pages: up to 120,000 \(safe default 500\)/);
    expect(warnings.textContent).toMatch(/No groq API key is saved/);
    expect(warnings.textContent).not.toMatch(/Links away/);
    expect(api.checkCrawlStart).toHaveBeenCalledWith(
      { blueprint_file: "alpha.json", overrides: {} },
      expect.any(AbortSignal),
    );
  });

  it("shows a refused start in the backend's own words, without blaming the backend", async () => {
    const reason = "Port 8765 is already in use. Choose another port.";
    vi.mocked(api.startCrawl).mockRejectedValue(new Error(reason));
    show();
    await screen.findByRole("option", { name: "alpha" });
    fireEvent.click(startButton());
    expect((await screen.findByRole("alert")).textContent).toBe(reason);
  });

  it.each([
    ["shows the graph soon after a start", false, 1],
    ["leaves someone who went to another page after the start where they are", true, 0],
  ])("%s", async (_, leaves, times) => {
    vi.mocked(api.startCrawl).mockResolvedValue({});
    const onNavigate = vi.fn();
    const { unmount } = show({ onNavigate });
    await screen.findByRole("option", { name: "alpha" });
    vi.useFakeTimers();
    fireEvent.click(startButton());
    await vi.advanceTimersByTimeAsync(100);
    expect(screen.getByText('Started "alpha.json".')).toBeTruthy();
    if (leaves) unmount();
    await vi.advanceTimersByTimeAsync(2000);
    expect(onNavigate).toHaveBeenCalledTimes(times);
  });

  it("stops the running crawl and says so", async () => {
    vi.mocked(api.fetchCrawlStatus).mockResolvedValue({ running: true });
    vi.mocked(api.stopCrawl).mockResolvedValue({ stopped: true });
    const onUserStopped = vi.fn();
    show({ onUserStopped });
    expect(await screen.findByText(/A crawl is running/)).toBeTruthy();
    expect(startButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Stop crawl" }));
    expect(await screen.findByText("Crawl stopped.")).toBeTruthy();
    expect(onUserStopped).toHaveBeenCalled();
  });

  it("says why the last crawl failed", async () => {
    const message = "The crawl of alpha.json stopped. The backend log has the details.";
    vi.mocked(api.fetchCrawlStatus).mockResolvedValue({
      running: false,
      last_error: { error_type: "OSError", message },
    });
    show();
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  it("says why the blueprint list could not load", async () => {
    vi.mocked(api.fetchBlueprints).mockRejectedValue(new Error("The API is not reachable."));
    show();
    expect(await screen.findByText(/The API is not reachable\./)).toBeTruthy();
  });

  it.each([
    ["offline" as const, /Offline mode: .* No key, no network/, "groq, llama (not used offline)"],
    ["live" as const, /Live mode: this fetches real pages and calls groq, llama\./, "groq, llama"],
  ])("says before the start what an %s crawl uses", async (mode, note, llm) => {
    serve(undefined, { scoring: { params: { scoring_type: "groq", model_information: "llama" } } });
    vi.mocked(fetchRunMode).mockResolvedValue(mode);
    show();
    expect(await screen.findByText(note)).toBeTruthy();
    expect(screen.getByText(llm)).toBeTruthy();
  });

  it("starts a recorded run again with its settings, and can go back to the blueprints", async () => {
    const overrides = { fetch: { min_delay: 4 } };
    const onRepeatDropped = vi.fn();
    const onStarted = vi.fn();
    vi.mocked(fetchRunInputs).mockResolvedValue({ ...INPUTS, overrides });
    vi.mocked(rerunCrawl).mockResolvedValue({ crawl_id: "wiki-2" });
    show({ repeat: RUN, onRepeatDropped, onStarted });

    expect(await screen.findByText(/Repeats wiki, started .* and random seed 11/)).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /blueprint/i })).toBeNull();
    await waitFor(() => {
      expect(startButton().disabled).toBe(false);
    });
    fireEvent.click(startButton());
    await waitFor(() => {
      expect(onStarted).toHaveBeenCalled();
    });
    expect(rerunCrawl).toHaveBeenCalledWith("wiki-1", overrides, "ask_model");
    expect(api.startCrawl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose a blueprint instead" }));
    expect(onRepeatDropped).toHaveBeenCalled();
  });

  it("starts a recorded run on its own answers when that is chosen", async () => {
    vi.mocked(fetchRunMode).mockResolvedValue("live");
    vi.mocked(fetchRunInputs).mockResolvedValue({ ...INPUTS, recorded_answers: 25 });
    vi.mocked(rerunCrawl).mockResolvedValue({ crawl_id: "wiki-2" });
    const { container } = show({ repeat: RUN });

    fireEvent.click(await screen.findByRole("radio", { name: "Use the recorded answers only" }));
    expect(screen.getByText(/This run recorded 25 answers/)).toBeTruthy();
    expect(screen.getByText(/takes the scores from the answers the run recorded/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    await waitFor(() => {
      expect(startButton().disabled).toBe(false);
    });
    fireEvent.click(startButton());
    await waitFor(() => {
      expect(rerunCrawl).toHaveBeenCalledWith("wiki-1", {}, "recorded");
    });
  });

  it("offers no recorded answers for a run that has none", async () => {
    vi.mocked(fetchRunMode).mockResolvedValue("live");
    vi.mocked(fetchRunInputs).mockResolvedValue(INPUTS);
    show({ repeat: RUN });
    await screen.findByText(/random seed 11/);
    expect(screen.queryByRole("group", { name: "LLM answers" })).toBeNull();
  });
});
