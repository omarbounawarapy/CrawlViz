import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { fetchCrawlStatus } from "../features/crawl-session";
import { API_STATUS_EVENT } from "../shared/api";
import useApiDown from "./useApiDown";

vi.mock("../features/crawl-session", () => ({ fetchCrawlStatus: vi.fn() }));

const announce = (reachable: boolean) => {
  act(() => {
    window.dispatchEvent(new CustomEvent(API_STATUS_EVENT, { detail: { reachable } }));
  });
};

afterEach(() => {
  vi.useRealTimers();
});

it("asks again while the backend is down, and stops once it answers", async () => {
  vi.useFakeTimers();
  vi.mocked(fetchCrawlStatus).mockRejectedValue(new Error("down"));
  const { result } = renderHook(() => useApiDown());
  expect(result.current).toBe(false);

  announce(false);
  expect(result.current).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(fetchCrawlStatus).toHaveBeenCalledTimes(1);

  announce(true);
  expect(result.current).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(9000));
  expect(fetchCrawlStatus).toHaveBeenCalledTimes(1);
});
