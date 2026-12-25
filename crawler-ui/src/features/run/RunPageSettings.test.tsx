import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INITIAL_STATE } from "../crawl-session";
import RunPage from "./RunPage";

const panel = vi.hoisted(() => ({ report: null }));
const runsApi = vi.hoisted(() => ({ fetchRunInputs: vi.fn(), rerunCrawl: vi.fn() }));

vi.mock("./RunOverrides", () => ({
  default: ({ onPatch }) => {
    panel.report = onPatch;
    return null;
  },
}));
vi.mock("./api", async (original) => ({
  ...(await original()),
  fetchBlueprints: vi.fn().mockResolvedValue({ blueprints: [] }),
  fetchCrawlStatus: vi.fn().mockResolvedValue({ running: false }),
  checkCrawlStart: vi.fn().mockResolvedValue({
    limits: [],
    llm_call_limit: null,
    llm_token_limit: null,
    llm_cost_limit_usd: null,
    problems: [],
  }),
}));
vi.mock("../runs", async (original) => ({ ...(await original()), ...runsApi }));

afterEach(cleanup);

describe("starting a recorded run again", () => {
  it("waits until the settings it was recorded with are known", async () => {
    const recorded = { fetch: { min_delay: 4 } };
    runsApi.fetchRunInputs.mockResolvedValue({ run_id: "wiki-1", blueprint: {}, overrides: recorded, seed: 11 });
    runsApi.rerunCrawl.mockResolvedValue({ crawl_id: "wiki-2" });
    const repeat = { run_id: "wiki-1", blueprint_name: "wiki", started_at: 1_790_000_000 };
    render(<RunPage state={INITIAL_STATE} metrics={{}} repeat={repeat} />);
    await screen.findByText(/random seed 11/);
    const start = screen.getByRole("button", { name: "Start crawl" });

    expect(start.disabled).toBe(true);

    act(() => panel.report(recorded));
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    await waitFor(() => expect(runsApi.rerunCrawl).toHaveBeenCalledWith("wiki-1", recorded, "ask_model"));
  });
});
