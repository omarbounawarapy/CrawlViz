import { afterEach, describe, it, expect, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import useBenchmarkJob from "./useBenchmarkJob";
import { fetchBenchmarkJob, startBenchmarkJob } from "./api";
import type { BenchmarkJob } from "./replies";

vi.mock("./api", () => ({
  fetchBenchmarkJob: vi.fn(),
  startBenchmarkJob: vi.fn(),
  stopBenchmarkJob: vi.fn(),
}));

const IDLE = { state: "idle", log: [] };

describe("useBenchmarkJob", () => {
  afterEach(() => vi.resetAllMocks());

  it("shows the start's own reply until the next poll answers", async () => {
    let answerPoll: (job: BenchmarkJob) => void = () => undefined;
    vi.mocked(fetchBenchmarkJob)
      .mockResolvedValueOnce(IDLE)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answerPoll = resolve;
          }),
      );
    vi.mocked(startBenchmarkJob).mockResolvedValue({ state: "running", log: ["started"] });
    const { result } = renderHook(() => useBenchmarkJob());
    await waitFor(() => {
      expect(fetchBenchmarkJob).toHaveBeenCalledTimes(1);
    });
    await act(() => Promise.resolve());

    await act(() => result.current.start("run", { reps: 2 }));
    expect(startBenchmarkJob).toHaveBeenCalledWith("run", { reps: 2 });
    expect(result.current.job.log).toEqual(["started"]);
    expect(result.current.running).toBe(true);

    await act(() => {
      answerPoll({ state: "done", log: ["finished"] });
      return Promise.resolve();
    });
    expect(result.current.job.log).toEqual(["finished"]);
    expect(result.current.running).toBe(false);
  });

  it("keeps the reason a start was refused", async () => {
    vi.mocked(fetchBenchmarkJob).mockResolvedValue(IDLE);
    vi.mocked(startBenchmarkJob).mockRejectedValue(new Error("A job is already running."));
    const { result } = renderHook(() => useBenchmarkJob());
    await act(() => result.current.start("analyze", {}));
    expect(result.current.error?.message).toBe("A job is already running.");
    expect(result.current.running).toBe(false);
  });
});
