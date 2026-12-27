import { afterEach, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { fetchCrawlStatus } from "../features/crawl-session";
import FailedCrawlBanner from "./FailedCrawlBanner";

vi.mock("../features/crawl-session", () => ({ fetchCrawlStatus: vi.fn() }));

const failure = {
  error_type: "FileNotFoundError",
  message: "The crawl of isi.json stopped. The backend log has the details.",
};

afterEach(() => {
  vi.useRealTimers();
});

it("says why the last crawl failed", async () => {
  vi.mocked(fetchCrawlStatus).mockResolvedValue({ running: false, last_error: failure });
  render(<FailedCrawlBanner />);
  expect((await screen.findByRole("alert")).textContent).toBe(failure.message);
});

it("notices a crawl that fails while the graph is open", async () => {
  vi.useFakeTimers();
  vi.mocked(fetchCrawlStatus).mockResolvedValue({ running: true, last_error: null });
  render(<FailedCrawlBanner />);
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.queryByRole("alert")).toBeNull();
  vi.mocked(fetchCrawlStatus).mockResolvedValue({ running: false, last_error: failure });
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.getByRole("alert").textContent).toBe(failure.message);
});
