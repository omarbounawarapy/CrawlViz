import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { INITIAL_STATE } from "../crawl-session";

const api = vi.hoisted(() => ({
  fetchBlueprints: vi.fn(),
  fetchTemplate: vi.fn(),
  fetchCrawlStatus: vi.fn(),
  startCrawl: vi.fn(),
  checkCrawlStart: vi.fn(),
  stopCrawl: vi.fn(),
}));
vi.mock("./api", () => api);
const fetchRunMode = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
vi.mock("../run-mode/api", () => ({ fetchRunMode }));

const runsApi = vi.hoisted(() => ({ fetchRunInputs: vi.fn(), rerunCrawl: vi.fn() }));
vi.mock("../runs/api", () => runsApi);
const loadSettings = vi.hoisted(() => vi.fn());
vi.mock("../config/loadSettings", () => ({ loadSettings }));

const { default: RunPage } = await import("./RunPage");

afterEach(() => {
  vi.clearAllMocks();
});

const listed = (file, topic = null) => ({ file, name: file.replace(".json", ""), topic });

function pending() {
  return new Promise(() => {});
}

describe("RunPage", () => {
  beforeEach(() => {
    localStorage.clear();
    api.checkCrawlStart.mockImplementation(pending);
    loadSettings.mockImplementation(pending);
  });

  it("cancels its loads when it leaves the screen, so a late reply sets no state", () => {
    api.fetchBlueprints.mockImplementation(pending);
    api.fetchCrawlStatus.mockImplementation(pending);

    const { unmount } = render(<RunPage state={INITIAL_STATE} metrics={{}} />);
    const [templatesSignal] = api.fetchBlueprints.mock.calls[0];
    const [statusSignal] = api.fetchCrawlStatus.mock.calls[0];
    unmount();

    expect(templatesSignal.aborted).toBe(true);
    expect(statusSignal.aborted).toBe(true);
  });

  it("lists the blueprints and loads the first one", async () => {
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json"), listed("beta.json", "tides")] });
    api.fetchTemplate.mockResolvedValue({ content: { stop_conditions: { max_nodes: 10 } } });
    api.fetchCrawlStatus.mockResolvedValue({ running: false, llm_calls: null });

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect(await screen.findByRole("option", { name: "beta: tides" })).toBeTruthy();
    await waitFor(() => {
      expect(api.fetchTemplate).toHaveBeenCalledWith("alpha.json", expect.any(AbortSignal));
    });
  });

  it("remembers the chosen blueprint for the next visit", async () => {
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json"), listed("beta.json")] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false });

    const { unmount } = render(<RunPage state={INITIAL_STATE} metrics={{}} />);
    fireEvent.change(await screen.findByLabelText("Blueprint"), { target: { value: "beta.json" } });
    unmount();
    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    await screen.findByRole("option", { name: "beta" });
    expect(screen.getByLabelText("Blueprint").value).toBe("beta.json");
  });

  it("warns before the start of a crawl larger than the safe defaults, and says what would refuse it", async () => {
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json")] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false });
    api.checkCrawlStart.mockResolvedValue({
      limits: [
        { name: "max_nodes", value: 120000, safe_value: 500 },
        { name: "max_depth", value: 5, safe_value: 5 },
      ],
      llm_call_limit: null,
      llm_token_limit: null,
      llm_cost_limit_usd: null,
      problems: ["No groq API key is saved. Add one on the Configuration page."],
    });

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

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
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json")] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false });
    api.startCrawl.mockRejectedValue(new Error(reason));

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);
    await screen.findByRole("option", { name: "alpha" });
    fireEvent.click(screen.getByRole("button", { name: "Start crawl" }));

    expect((await screen.findByRole("alert")).textContent).toBe(reason);
  });

  it("says why the last crawl failed", async () => {
    const message = "The crawl of alpha.json stopped. The backend log has the details.";
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json")] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false, last_error: { error_type: "OSError", message } });

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  it("says why the blueprint list could not load", async () => {
    api.fetchBlueprints.mockRejectedValue(new Error("The API is not reachable."));
    api.fetchCrawlStatus.mockImplementation(pending);

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect(await screen.findByText(/The API is not reachable\./)).toBeTruthy();
  });

  it.each([
    ["offline", /Offline mode: .* No key, no network/, "groq, llama (not used offline)"],
    ["live", /Live mode: this fetches real pages and calls groq, llama\./, "groq, llama"],
  ])("says before the start what an %s crawl uses", async (mode, note, llm) => {
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json")] });
    api.fetchTemplate.mockResolvedValue({
      content: { scoring: { params: { scoring_type: "groq", model_information: "llama" } } },
    });
    api.fetchCrawlStatus.mockResolvedValue({ running: false });
    fetchRunMode.mockResolvedValue(mode);

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect(await screen.findByText(note)).toBeTruthy();
    expect(screen.getByText(llm)).toBeTruthy();
  });

  it("starts a recorded run again with its settings, and can go back to the blueprints", async () => {
    const overrides = { fetch: { min_delay: 4 } };
    const onRepeatDropped = vi.fn();
    const onStarted = vi.fn();
    api.fetchBlueprints.mockResolvedValue({ blueprints: [listed("alpha.json")] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false });
    loadSettings.mockImplementation(pending);
    runsApi.fetchRunInputs.mockResolvedValue({ run_id: "wiki-1", blueprint: {}, overrides, seed: 11 });
    runsApi.rerunCrawl.mockResolvedValue({ crawl_id: "wiki-2" });
    const repeat = { run_id: "wiki-1", blueprint_name: "wiki", started_at: 1_790_000_000 };

    render(
      <RunPage
        state={INITIAL_STATE}
        metrics={{}}
        repeat={repeat}
        onRepeatDropped={onRepeatDropped}
        onStarted={onStarted}
      />,
    );

    expect(await screen.findByText(/Repeats wiki, started .* and random seed 11/)).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /blueprint/i })).toBeNull();
    const start = screen.getByRole("button", { name: /^(Run|Start)/ });
    await waitFor(() => expect(start.disabled).toBe(false));
    fireEvent.click(start);
    await waitFor(() => expect(onStarted).toHaveBeenCalled());
    expect(runsApi.rerunCrawl).toHaveBeenCalledWith("wiki-1", overrides, "ask_model");
    expect(api.startCrawl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose a blueprint instead" }));
    expect(onRepeatDropped).toHaveBeenCalled();
  });

  it("starts a recorded run on its own answers when that is chosen", async () => {
    fetchRunMode.mockResolvedValue("live");
    runsApi.fetchRunInputs.mockResolvedValue({
      run_id: "wiki-1",
      blueprint: {},
      overrides: {},
      seed: 11,
      recorded_answers: 25,
    });
    runsApi.rerunCrawl.mockResolvedValue({ crawl_id: "wiki-2" });
    const repeat = { run_id: "wiki-1", blueprint_name: "wiki", started_at: 1_790_000_000 };
    const { container } = render(<RunPage state={INITIAL_STATE} metrics={{}} repeat={repeat} />);

    fireEvent.click(await screen.findByRole("radio", { name: "Use the recorded answers only" }));
    expect(screen.getByText(/This run recorded 25 answers/)).toBeTruthy();
    expect(screen.getByText(/takes the scores from the answers the run recorded/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    const start = screen.getByRole("button", { name: /^(Run|Start)/ });
    await waitFor(() => expect(start.disabled).toBe(false));
    fireEvent.click(start);

    await waitFor(() => expect(runsApi.rerunCrawl).toHaveBeenCalledWith("wiki-1", {}, "recorded"));
  });

  it("offers no recorded answers for a run that has none", async () => {
    fetchRunMode.mockResolvedValue("live");
    runsApi.fetchRunInputs.mockResolvedValue({
      run_id: "wiki-1",
      blueprint: {},
      overrides: {},
      seed: 11,
      recorded_answers: 0,
    });
    render(<RunPage state={INITIAL_STATE} metrics={{}} repeat={{ run_id: "wiki-1", started_at: 1 }} />);
    await screen.findByText(/random seed 11/);
    expect(screen.queryByRole("group", { name: "LLM answers" })).toBeNull();
  });
});
