import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, request } from "./http";

function reply(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, statusText: String(status), json: () => Promise.resolve(body) };
}

beforeEach(() => vi.stubEnv("VITE_API_TOKEN", "build-token"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("request", () => {
  it("reads a version 2 error reply into its code, field and params", async () => {
    const body = {
      error: {
        code: "crawl_not_running",
        message: "The crawl x is not running.",
        params: { crawl_id: "x" },
        field: null,
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(reply(409, body))),
    );
    const error = await request("POST", "/api/v2/crawls/x/stop").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.message).toBe("The crawl x is not running.");
    expect([apiError.status, apiError.code, apiError.params]).toEqual([409, "crawl_not_running", { crawl_id: "x" }]);
  });

  it("keeps the field a version 2 validation error is about", async () => {
    const body = { error: { code: "request_invalid", message: "Not valid.", params: {}, field: "blueprint_file" } };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(reply(422, body))),
    );
    const error = (await request("POST", "/api/v2/crawls", { body: {} }).catch((e: unknown) => e)) as ApiError;
    expect(error.field).toBe("blueprint_file");
  });

  it.each([
    ["version 2", { error: { code: "models_unavailable", message: "Groq did not answer." } }, "Groq did not answer."],
    ["version 1", { detail: "boom" }, "The backend failed handling /config/x (502). boom"],
  ])("words a %s server error for the person who reads it", async (_version, body, message) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(reply(502, body))),
    );
    const error = (await request("GET", "/config/x").catch((e: unknown) => e)) as ApiError;
    expect(error.message).toBe(message);
  });

  it("returns the parsed reply when it is ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(reply(200, { state: "idle" }))),
    );
    await expect(request<{ state: string }>("GET", "/api/v2/status")).resolves.toEqual({ state: "idle" });
  });
});
