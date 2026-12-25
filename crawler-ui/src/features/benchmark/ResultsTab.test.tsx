import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchBenchmarkCurves } from "./api";
import type { ArmCurve, BenchmarkCurves } from "./replies";
import ResultsTab from "./ResultsTab";

vi.mock("./api", () => ({ fetchBenchmarkCurves: vi.fn() }));

const curve = (mean: number | null, ci95: number | null = null): ArmCurve => ({
  runs: 2,
  short: 0,
  rel_per_call: null,
  rel_per_1k_tokens: 1.5,
  points: Array.from({ length: 10 }, (_, index) => ({ k: index + 1, mean, ci95 })),
});

const CURVES: BenchmarkCurves = {
  series: { new_arm: curve(0.3), bfs: curve(0.25), cascade: curve(0.5, 0.1) },
  validity: { cascade: { valid: 2, invalid: 1 } },
};

describe("ResultsTab", () => {
  afterEach(() => vi.resetAllMocks());

  it("gives each arm's figures, in reading order, and n/a for what no run measured", async () => {
    vi.mocked(fetchBenchmarkCurves).mockResolvedValue(CURVES);
    render(<ResultsTab />);
    const summary = await screen.findByRole("region", { name: "Summary table" });
    const [, ...rows] = within(summary).getAllByRole("row");
    expect(rows.map((row) => row.textContent)).toEqual([
      "The cascade cascade20.50 ±0.10n/an/an/a1.502 / 10",
      "Breadth first bfs20.25n/an/an/a1.500 / 00",
      "new_arm20.30n/an/an/a1.500 / 00",
    ]);
  });

  it("shows the values under the pointer until Escape", async () => {
    vi.mocked(fetchBenchmarkCurves).mockResolvedValue(CURVES);
    render(<ResultsTab />);
    const chart = await screen.findByRole("img", { name: /At k = 10: The cascade 0.50, new_arm 0.30/ });
    vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 640, 300));
    fireEvent.mouseMove(chart, { clientX: 44 });
    expect(within(chart).getByText("k = 1")).toBeTruthy();
    expect(within(chart).getByText("Breadth first: 0.25")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(within(chart).queryByText("k = 1")).toBeNull();
  });

  it("never shows the figures of one threshold under the name of the other", async () => {
    vi.mocked(fetchBenchmarkCurves)
      .mockResolvedValueOnce(CURVES)
      .mockReturnValueOnce(new Promise(() => undefined));
    render(<ResultsTab />);
    await screen.findByRole("region", { name: "Summary table" });
    fireEvent.click(screen.getByRole("tab", { name: "Target (2) only" }));
    expect(vi.mocked(fetchBenchmarkCurves).mock.lastCall?.[0]).toBe(2);
    expect(screen.queryByRole("region", { name: "Summary table" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading…");
  });

  it("says when no run counts yet", async () => {
    vi.mocked(fetchBenchmarkCurves).mockResolvedValue({ series: {}, validity: {} });
    render(<ResultsTab />);
    expect(await screen.findByText("No valid runs yet.")).toBeTruthy();
  });
});
