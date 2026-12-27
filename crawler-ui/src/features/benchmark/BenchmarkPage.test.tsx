import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import BenchmarkPage from "./BenchmarkPage";
import { putAuditLabel, startBenchmarkJob } from "./api";
import type { ProtocolSummary } from "./replies";

const EMPTY_PROTOCOL = {
  hypotheses: [],
  arms: [],
  budgets: [],
  models: [],
  primary_metric: "",
  amendments: [],
};
let overviewProtocol: ProtocolSummary | null = null;
let auditLabels: Record<string, number> = {};

const curve = (mean: number) => ({
  runs: 2,
  points: Array.from({ length: 10 }, (_, i) => ({ k: i + 1, mean, ci95: 0.1 })),
});
const RUN = {
  name: "cascade-rep0",
  policy: "cascade",
  rep: 0,
  budget: 50,
  fetched: 2,
  found: 1,
  harvest30: null,
  input_tokens: 10,
  output_tokens: 5,
  valid: true,
  status: "ok",
};

vi.mock("./api", () => ({
  fetchBenchmarkOverview: () =>
    Promise.resolve({
      protocol: overviewProtocol ?? {
        hypotheses: [{ id: "H1", text: "Cascade beats bfs.", comparison: "cascade vs bfs" }],
        primary_metric: "harvest@30",
        budgets: [50],
        arms: [{ arm: "cascade", repeats: "10", scopes: "rep0..rep9", llm: "yes" }],
        models: [{ role: "Judge", provider: "groq", model: "j" }],
        amendments: [{ title: "2026-10-15, a change", body: "Why." }],
      },
      graphs: {},
      audit: null,
      runs: 3,
    }),
  fetchAudit: (annotator: string) =>
    Promise.resolve({
      items: [{ id: "1", title: "Page one", excerpt: "x", human_label: auditLabels[annotator] ?? null }],
      done: 0,
    }),
  putAuditLabel: vi.fn(() => Promise.resolve({})),
  fetchAuditScore: () => Promise.reject(new Error("no annotated items yet")),
  fetchBenchmarkCurves: () =>
    Promise.resolve({
      series: { cascade: curve(0.5), bfs: curve(0.25) },
      validity: { cascade: { valid: 2, invalid: 1 } },
    }),
  fetchBenchmarkRuns: () =>
    Promise.resolve([
      RUN,
      { ...RUN, name: "bad", policy: "no_llm", valid: false, problems: ["stalled after 3 of 50 pages"] },
    ]),
  fetchBenchmarkRun: () =>
    Promise.resolve({ ...RUN, labels: [0, 2], sequence: ["Seed%20page", "Target"], manifest: {}, settings: {} }),
  fetchBenchmarkEstimate: () => Promise.resolve({ arms: {} }),
  fetchBenchmarkJob: () => Promise.resolve({ state: "idle", log: [] }),
  startBenchmarkJob: vi.fn(() => Promise.resolve({ state: "running", log: [] })),
  stopBenchmarkJob: vi.fn(() => Promise.resolve({ state: "idle", log: [] })),
}));

describe("BenchmarkPage", () => {
  afterEach(() => {
    overviewProtocol = null;
    auditLabels = {};
  });

  it("says there is no study protocol yet instead of showing empty headings", async () => {
    overviewProtocol = EMPTY_PROTOCOL;
    render(<BenchmarkPage />);
    expect(await screen.findByText(/No study protocol has been written yet/)).toBeTruthy();
    expect(screen.queryByText("Hypotheses")).toBeNull();
    expect(screen.queryByText(/Primary metric/)).toBeNull();
  });

  it("shows the hypotheses on the overview", async () => {
    render(<BenchmarkPage />);
    expect(await screen.findByText(/Cascade beats bfs/)).toBeTruthy();
  });

  it("saves an audit answer without showing the judge label", async () => {
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Audit" }));
    expect(await screen.findByText("Page one")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Topical (1)" }));
    await waitFor(() => {
      expect(putAuditLabel).toHaveBeenCalledWith("1", 1, "1");
    });
    expect(screen.queryByText(/judge_label/)).toBeNull();
  });

  it("answers the focused audit item from the keyboard and clears it with Backspace", async () => {
    vi.mocked(putAuditLabel).mockClear();
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Audit" }));
    await screen.findByText("Page one");
    const radio = screen.getByRole("radio", { name: "Not relevant (0)" });
    radio.focus();
    fireEvent.keyDown(radio, { key: "2" });
    await waitFor(() => {
      expect(putAuditLabel).toHaveBeenLastCalledWith("1", 2, "1");
    });
    fireEvent.keyDown(radio, { key: "Backspace" });
    await waitFor(() => {
      expect(putAuditLabel).toHaveBeenLastCalledWith("1", null, "1");
    });
  });

  it("never shows one annotator's answers to the other", async () => {
    auditLabels = { 1: 2 };
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Audit" }));
    expect(await screen.findByText("1 of 1 answered")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Annotator 2" }));
    expect(screen.queryByText("1 of 1 answered")).toBeNull();
    expect(await screen.findByText("0 of 1 answered")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Target (2)" }).getAttribute("aria-checked")).toBe("false");
  });

  it("starts a run with the repeats typed into the number box", async () => {
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    const repeats = await screen.findByRole<HTMLInputElement>("textbox", { name: "Repeats" });
    expect(repeats.value).toBe("1");
    fireEvent.change(repeats, { target: { value: "3" } });
    fireEvent.change(repeats, { target: { value: "2.5" } });
    expect(screen.getByText("Enter a whole number, like 12.")).toBeTruthy();
    fireEvent.change(repeats, { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(() => {
      expect(startBenchmarkJob).toHaveBeenCalledWith("run", expect.objectContaining({ reps: 4 }));
    });
  });

  it("starts no run without a number of repeats", async () => {
    vi.mocked(startBenchmarkJob).mockClear();
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    const repeats = await screen.findByRole<HTMLInputElement>("textbox", { name: "Repeats" });
    for (const typed of ["", "0"]) {
      fireEvent.change(repeats, { target: { value: typed } });
      expect(screen.getByText("Enter how many times to run it, at least 1.")).toBeTruthy();
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start run" }).disabled).toBe(true);
    }
  });

  it("draws the harvest curves and gives the same values as tables", async () => {
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Results" }));
    expect(await screen.findByRole("img", { name: /At k = 10: The cascade 0.50, Breadth first 0.25/ })).toBeTruthy();
    expect(screen.getByText("The curves as a table")).toBeTruthy();
    expect(screen.getByText("2 / 1")).toBeTruthy();
  });

  it("shows the visit order of the run that is chosen", async () => {
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    fireEvent.click(await screen.findByRole("button", { name: "The cascade, repeat 0" }));
    expect(await screen.findByText(/1 relevant of 2 fetched/)).toBeTruthy();
    expect(screen.getByText(/Seed page: Not relevant/)).toBeTruthy();
  });

  it("says why a run is invalid, and names each arm in words beside its id", async () => {
    render(<BenchmarkPage />);
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    expect(await screen.findByText("stalled after 3 of 50 pages")).toBeTruthy();
    expect(screen.getByRole("button", { name: "The cascade without the LLM, repeat 0" })).toBeTruthy();
    expect(screen.getByText("no_llm")).toBeTruthy();
  });
});
