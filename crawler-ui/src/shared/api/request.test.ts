// The shared HTTP client: how a request reports an unreachable backend, server errors and the
// session token. Feature api modules build on `request`, so they are not tested for this again.
import { describe, it, expect, vi, afterEach, beforeEach, type Mock } from "vitest";
import { must } from "../../test/sketch";
import { request, isAbortError, ApiError, API_STATUS_EVENT } from "./http";

interface SentOptions {
  headers: Record<string, string>;
  signal?: AbortSignal;
}

type Answer = (url: string, options: SentOptions) => Promise<unknown>;

function stubFetch(answer: Answer) {
  const fn = vi.fn(answer);
  vi.stubGlobal("fetch", fn);
  return fn;
}

const reply = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: String(status),
  json: () => Promise.resolve(body),
});

/** Notes what the client announces about the backend while `during` runs. */
async function announced(during: () => Promise<unknown>) {
  const seen: boolean[] = [];
  const listener = (event: Event) => {
    seen.push((event as CustomEvent<{ reachable: boolean }>).detail.reachable);
  };
  window.addEventListener(API_STATUS_EVENT, listener);
  await during();
  window.removeEventListener(API_STATUS_EVENT, listener);
  return seen;
}

const errorOf = (sent: Promise<unknown>) =>
  sent.then(
    () => null,
    (error: unknown) => error,
  );

const fetchTemplates = () => request("GET", "/templates");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("request errors", () => {
  beforeEach(() => vi.stubEnv("VITE_API_TOKEN", "build-token"));

  it("says the backend is unreachable and announces it", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    const seen = await announced(() => expect(fetchTemplates()).rejects.toThrow(/Cannot reach the backend/));
    expect(seen).toEqual([false]);
  });

  it("passes an abort signal to fetch, and a cancelled request is not reported as an unreachable backend", async () => {
    const fn = stubFetch(() => Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
    const { signal } = new AbortController();
    const seen = await announced(async () => {
      expect(isAbortError(await errorOf(request("GET", "/api/v2/datasets/pages/records", { signal })))).toBe(true);
    });
    expect(must(fn.mock.lastCall)[1].signal).toBe(signal);
    expect(seen).toEqual([]);
  });

  it("explains a bare 404 as a missing endpoint", async () => {
    stubFetch(() => Promise.resolve(reply(404, { detail: "Not Found" })));
    await expect(fetchTemplates()).rejects.toThrow(/no endpoint \/templates/);
  });

  it("keeps a specific detail from the server", async () => {
    stubFetch(() => Promise.resolve(reply(409, { detail: "A crawl is already running" })));
    await expect(fetchTemplates()).rejects.toThrow("A crawl is already running");
  });

  it("turns structured validation errors into field paths", async () => {
    const errors = [{ path: "fetch.min_delay", message: "Input should be >= 0" }];
    stubFetch(() => Promise.resolve(reply(422, { detail: { errors } })));
    const error = await errorOf(request("PUT", "/config", { body: { values: { fetch: { min_delay: -1 } } } }));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: "fetch.min_delay: Input should be >= 0", errors });
  });
});

// A fresh module per test: the client keeps the session token in a module-level cache.
async function freshClient() {
  vi.resetModules();
  const { request: freshRequest } = await import("./http");
  return {
    list: () => freshRequest("GET", "/templates"),
    remove: (name: string) => freshRequest("DELETE", `/templates/${name}`),
    stop: () => freshRequest("POST", "/stop"),
  };
}

const callsTo = (fn: Mock<Answer>, path: string) => fn.mock.calls.filter(([url]) => url.endsWith(path));

describe("request session token", () => {
  beforeEach(() => vi.stubEnv("VITE_API_TOKEN", ""));

  it("uses the token the build was given and never asks /session", async () => {
    vi.stubEnv("VITE_API_TOKEN", "build-token");
    const fn = stubFetch(() => Promise.resolve(reply(200, {})));
    const { list } = await freshClient();
    await list();
    expect(callsTo(fn, "/session")).toHaveLength(0);
    expect(must(fn.mock.calls[0])[1].headers.Authorization).toBe("Bearer build-token");
  });

  it("fetches /session once, keeps the token, and sends it with a JSON content type on every call", async () => {
    const fn = stubFetch((url) =>
      Promise.resolve(url.endsWith("/session") ? reply(200, { token: "abc" }) : reply(200, {})),
    );
    const { list, remove, stop } = await freshClient();
    await Promise.all([list(), list()]);
    await remove("a.json");
    await stop();

    expect(callsTo(fn, "/session")).toHaveLength(1);
    for (const [url, opts] of fn.mock.calls.filter(([u]) => !u.endsWith("/session"))) {
      expect(opts.headers.Authorization, url).toBe("Bearer abc");
      expect(opts.headers["Content-Type"], url).toBe("application/json");
    }
  });

  it("on a 401 drops the token, asks /session again and retries the call once", async () => {
    let issued = 0;
    const fn = stubFetch((url, opts) => {
      if (url.endsWith("/session")) return Promise.resolve(reply(200, { token: `token-${String(++issued)}` }));
      const fresh = opts.headers.Authorization === "Bearer token-2";
      return Promise.resolve(fresh ? reply(200, { templates: [] }) : reply(401, { detail: "The API token is wrong." }));
    });
    const { list } = await freshClient();
    await expect(list()).resolves.toEqual({ templates: [] });
    expect(callsTo(fn, "/session")).toHaveLength(2);
    expect(callsTo(fn, "/templates")).toHaveLength(2);
  });

  it("shows the backend's message when the retry is refused too", async () => {
    const fn = stubFetch((url) =>
      Promise.resolve(
        url.endsWith("/session")
          ? reply(200, { token: "abc" })
          : reply(401, { detail: "The API token is missing or wrong." }),
      ),
    );
    const { list } = await freshClient();
    await expect(list()).rejects.toThrow("The API token is missing or wrong.");
    expect(callsTo(fn, "/templates")).toHaveLength(2);
  });

  it("does not cache a failed /session lookup", async () => {
    let sessionCalls = 0;
    stubFetch((url) => {
      if (url.endsWith("/session")) {
        sessionCalls += 1;
        return Promise.resolve(
          sessionCalls === 1
            ? reply(404, { detail: "Token comes from the environment." })
            : reply(200, { token: "abc" }),
        );
      }
      return Promise.resolve(reply(200, {}));
    });
    const { list } = await freshClient();
    await expect(list()).rejects.toThrow("Token comes from the environment.");
    await expect(list()).resolves.toEqual({});
  });
});
