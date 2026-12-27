import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { deriveMetrics, INITIAL_STATE } from "../crawl-session";
import { fetchRunInputs, rerunCrawl, type RunSummary } from "../runs";
import { checkCrawlStart, fetchBlueprints, fetchCrawlStatus } from "./api";
import type { RunOverridesProps } from "./RunOverrides";
import RunPage from "./RunPage";

const panel = vi.hoisted((): { report: RunOverridesProps["onPatch"] } => ({ report: () => undefined }));

vi.mock("./RunOverrides", () => ({
  RunOverrides: ({ onPatch }: RunOverridesProps) => {
    panel.report = onPatch;
    return null;
  },
}));
vi.mock("./api");
vi.mock("../runs/api");

it("waits with the start of a recorded run until its settings are known", async () => {
  const recorded = { fetch: { min_delay: 4 } };
  vi.mocked(fetchBlueprints).mockResolvedValue({ blueprints: [] });
  vi.mocked(fetchCrawlStatus).mockResolvedValue({ running: false });
  vi.mocked(checkCrawlStart).mockReturnValue(new Promise(() => undefined));
  vi.mocked(fetchRunInputs).mockResolvedValue({
    run_id: "wiki-1",
    blueprint: {},
    overrides: recorded,
    seed: 11,
    recorded_answers: 0,
  });
  vi.mocked(rerunCrawl).mockResolvedValue({ crawl_id: "wiki-2" });
  render(
    <RunPage
      onNavigate={vi.fn()}
      state={INITIAL_STATE}
      metrics={deriveMetrics(INITIAL_STATE)}
      onStarted={vi.fn()}
      onUserStopped={vi.fn()}
      repeat={{ run_id: "wiki-1", blueprint_name: "wiki", started_at: 1_790_000_000 } as RunSummary}
      onRepeatDropped={vi.fn()}
    />,
  );
  await screen.findByText(/random seed 11/);
  const start = screen.getByRole<HTMLButtonElement>("button", { name: "Start crawl" });
  expect(start.disabled).toBe(true);

  act(() => {
    panel.report(recorded);
  });
  expect(start.disabled).toBe(false);
  fireEvent.click(start);
  await waitFor(() => {
    expect(rerunCrawl).toHaveBeenCalledWith("wiki-1", recorded, "ask_model");
  });
});
