import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { deleteRun, fetchComparison, fetchRuns, rerunCrawl, restoreRun, type RunSummary } from "./api";
import RunsPage from "./RunsPage";

vi.mock("./api", () => ({
  fetchRuns: vi.fn(),
  deleteRun: vi.fn(),
  restoreRun: vi.fn(),
  rerunCrawl: vi.fn(),
  fetchComparison: vi.fn(),
}));

const RUN: RunSummary = {
  run_id: "wiki-1",
  blueprint_name: "wiki",
  topic: "diabetes care",
  started_at: 1_790_000_000,
  mode: "offline",
  model: "m",
  rerun_of: null,
  pages_found: 1300,
  pages_fetched: 40,
  pages_expanded: 23,
  llm_calls: 1,
  input_tokens: 900,
  output_tokens: 100,
  duration_seconds: 12.5,
  end_reason: "MAX_NODES_REACHED",
  recording: false,
  size_bytes: 10,
  problem: null,
};

const serve = (runs: RunSummary[], total = runs.length) => {
  vi.mocked(fetchRuns).mockResolvedValue({ total, runs });
};
const onStarted = vi.fn();
const onEdit = vi.fn();
const page = (onOpen = vi.fn().mockResolvedValue(undefined)) =>
  render(<RunsPage onOpen={onOpen} onStarted={onStarted} onEdit={onEdit} />);

describe("RunsPage", () => {
  beforeEach(() => {
    serve([RUN]);
    vi.mocked(deleteRun).mockResolvedValue({ run_id: "wiki-1", restorable_until: 1 });
    vi.mocked(restoreRun).mockResolvedValue(RUN);
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("says of each run what it was, how far it got and how it ended", async () => {
    page();
    const row = (await screen.findByRole("rowheader")).closest("tr");
    for (const words of [/wiki/, /diabetes care/, /Offline demo/, /40 of 1,300 found/, /1 call1,000 tokens/, /12\.5s/])
      expect(row?.textContent).toMatch(words);
    expect(row?.textContent).not.toMatch(/MAX_NODES/);
  });

  it("opens a run, and says why when it cannot", async () => {
    const onOpen = vi.fn().mockRejectedValue(new Error("The backend is gone."));
    page(onOpen);
    fireEvent.click(await screen.findByRole("button", { name: /^Open the run wiki/ }));
    expect(onOpen).toHaveBeenCalledWith(RUN);
    expect((await screen.findByRole("alert")).textContent).toMatch(/did not work\. The backend is gone\./);
  });

  it("offers no way to open a run that cannot be opened, and no way to delete a running one", async () => {
    serve([
      { ...RUN, run_id: "newer", problem: "newer_format" },
      { ...RUN, run_id: "now", recording: true, end_reason: null },
    ]);
    page();
    expect(await screen.findByText(/Update CrawlViz to open it/)).toBeTruthy();
    expect(screen.getByText("Still running")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Open/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /^Delete/ })).toHaveLength(1);
  });

  it("deletes on the second press and takes it back with Undo", async () => {
    page();
    const button = await screen.findByRole("button", { name: /^Delete the run wiki/ });
    fireEvent.click(button);
    expect(deleteRun).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    });
    expect(deleteRun).toHaveBeenCalledWith("wiki-1");
    expect(restoreRun).toHaveBeenCalledWith("wiki-1");
  });

  it("pages through a long list", async () => {
    serve([RUN], 30);
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Older runs" }));
    await waitFor(() => {
      expect(fetchRuns).toHaveBeenLastCalledWith(25, 25, expect.anything());
    });
  });

  it("says what to do when there is nothing yet", async () => {
    serve([]);
    page();
    expect(await screen.findByText(/Start one on the Run page/)).toBeTruthy();
  });

  it("has no accessibility violations", async () => {
    const { container } = page();
    await screen.findByRole("table");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("hands a run over to be edited", async () => {
    page();
    fireEvent.click(await screen.findByRole("button", { name: /^Edit wiki.* and run it again$/ }));
    expect(onEdit).toHaveBeenCalledWith(RUN);
  });

  it("runs a crawl again once that is confirmed, and says why when it cannot", async () => {
    serve([{ ...RUN, rerun_of: "wiki-0" }]);
    vi.mocked(rerunCrawl).mockResolvedValueOnce({ crawl_id: "wiki-2" }).mockRejectedValueOnce(new Error("It is busy."));
    page();
    expect(await screen.findByText("Repeats wiki-0")).toBeTruthy();
    const runAgain = () => {
      fireEvent.click(screen.getByRole("button", { name: /^Run wiki.* again$/ }));
      expect(onStarted).toHaveBeenCalledTimes(vi.mocked(rerunCrawl).mock.calls.length);
      fireEvent.click(screen.getByText("Start this crawl again?"));
    };
    runAgain();
    await waitFor(() => {
      expect(onStarted).toHaveBeenCalledTimes(1);
    });
    expect(rerunCrawl).toHaveBeenCalledWith("wiki-1");
    runAgain();
    expect((await screen.findByRole("alert")).textContent).toMatch(/It is busy\./);
  });

  it("compares the two runs that are ticked, and goes back to the list with them ticked", async () => {
    const other = { ...RUN, run_id: "wiki-2", blueprint_name: "isi", pages_fetched: 12 };
    serve([RUN, other, { ...RUN, run_id: "wiki-3", blueprint_name: "third" }]);
    vi.mocked(fetchComparison).mockResolvedValue({
      first: RUN,
      second: other,
      inputs_known: true,
      differences: [
        { area: "run", path: "seed", first: 5, second: 6 },
        { area: "settings", path: "fetch.min_delay", first: 1, second: null },
      ],
      prompts: { first: 5, second: 4, both: 3 },
      fetched_by_both: 9,
      only_first: [{ url: "https://x.org/a", depth: 1, priority: 0.5, llm_score: null }],
      only_second: [],
    });
    const { container } = page();
    fireEvent.click(await screen.findByRole("checkbox", { name: /^Compare wiki/ }));
    expect(screen.getByText(/wiki is ticked/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: /^Compare isi/ }));
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /^Compare third/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Compare the two runs" }));

    expect((await screen.findByRole("row", { name: /min_delay/ })).textContent).toBe(
      "Settings: fetch.min_delay1not set",
    );
    expect(screen.getByRole("row", { name: /^Random seed/ }).textContent).toBe("Random seed56");
    expect(fetchComparison).toHaveBeenCalledWith("wiki-1", "wiki-2", expect.anything());
    expect(screen.getByRole("row", { name: /^Pages fetched/ }).textContent).toBe("Pages fetched109");
    expect(screen.getByText(/the same in both: 3\./)).toBeTruthy();
    expect(screen.getByText("https://x.org/a").closest("li")?.textContent).toMatch(/50$/);
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Back to the runs" }));
    expect((await screen.findByRole<HTMLInputElement>("checkbox", { name: /^Compare isi/ })).checked).toBe(true);
  });
});
