import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { fetchCrawlStatus } from "../api";
import { INITIAL_STATE } from "../model/initialState";
import { useCrawlEndCheck } from "./useCrawlEndCheck";

vi.mock("../api", () => ({ fetchCrawlStatus: vi.fn() }));

const CUT_OFF = { ...INITIAL_STATE, status: "RUNNING", connectionStatus: "DISCONNECTED" };
const pass = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  fetchCrawlStatus.mockReset();
});
afterEach(() => vi.useRealTimers());

it("reports the end once the backend says no crawl is running", async () => {
  const dispatch = vi.fn();
  fetchCrawlStatus.mockResolvedValue({ running: true, crawl_state: "running" });
  renderHook(() => useCrawlEndCheck(CUT_OFF, dispatch));
  await pass(0);
  expect(dispatch).not.toHaveBeenCalled();

  fetchCrawlStatus.mockResolvedValue({ running: false, crawl_state: "failed" });
  await pass(3000);
  expect(dispatch).toHaveBeenCalledWith({ type: "__CRAWL_ENDED", crawl_state: "failed" });
});

it("keeps checking after a request that failed", async () => {
  const dispatch = vi.fn();
  fetchCrawlStatus.mockRejectedValueOnce(new Error("down"));
  fetchCrawlStatus.mockResolvedValue({ running: false, crawl_state: "idle" });
  renderHook(() => useCrawlEndCheck(CUT_OFF, dispatch));
  await pass(3000);
  expect(dispatch).toHaveBeenCalledWith({ type: "__CRAWL_ENDED", crawl_state: "idle" });
});

it.each([
  ["the feed is open", { connectionStatus: "CONNECTED" }],
  ["the end is known", { status: "STOPPED" }],
  ["a past moment is replayed", { _replayIndex: 4 }],
])("does not ask while %s", async (_when, change) => {
  renderHook(() => useCrawlEndCheck({ ...CUT_OFF, ...change }, vi.fn()));
  await pass(6000);
  expect(fetchCrawlStatus).not.toHaveBeenCalled();
});

it("does not ask while the sample plays", async () => {
  renderHook(() => useCrawlEndCheck(CUT_OFF, vi.fn(), { enabled: false }));
  await pass(6000);
  expect(fetchCrawlStatus).not.toHaveBeenCalled();
});
