import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { startCrawl } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("startCrawl", () => {
  beforeEach(() => vi.stubEnv("VITE_API_TOKEN", "build-token"));

  it("sends run overrides only when there are some", async () => {
    const fn = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
    vi.stubGlobal("fetch", fn);

    await startCrawl("a.json", {});
    await startCrawl("a.json", { fetch: { min_delay: 2 } });

    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ templateName: "a.json" });
    expect(JSON.parse(fn.mock.calls[1][1].body)).toEqual({
      templateName: "a.json",
      overrides: { fetch: { min_delay: 2 } },
    });
  });
});
