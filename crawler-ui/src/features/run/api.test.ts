import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { startCrawl } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("startCrawl", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_TOKEN", "build-token");
  });

  it("sends run overrides only when there are some", async () => {
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      return Promise.resolve(Response.json({}));
    });

    await startCrawl("a.json", {});
    await startCrawl("a.json", { fetch: { min_delay: 2 } });

    expect(sent).toEqual([
      { templateName: "a.json" },
      { templateName: "a.json", overrides: { fetch: { min_delay: 2 } } },
    ]);
  });
});
