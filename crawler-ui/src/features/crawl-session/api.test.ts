import { beforeEach, expect, it, vi } from "vitest";
import { request } from "../../shared/api";
import { fetchStreamUrl } from "./api";

vi.mock("../../shared/api", () => ({ request: vi.fn() }));

const answer = (running: string | null) =>
  vi
    .mocked(request)
    .mockImplementation((_method: string, path: string) =>
      Promise.resolve(path === "/api/v2/status" ? { stream_url: running } : { crawl_stream_url: "ws://saved" }),
    );

beforeEach(() => vi.mocked(request).mockReset());

it("follows the running crawl on its own port", async () => {
  answer("ws://running");
  await expect(fetchStreamUrl()).resolves.toBe("ws://running");
});

it("waits for the next crawl on the port of the saved settings", async () => {
  answer(null);
  await expect(fetchStreamUrl()).resolves.toBe("ws://saved");
});
