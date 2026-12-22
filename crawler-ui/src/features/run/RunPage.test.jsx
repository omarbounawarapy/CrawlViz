import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INITIAL_STATE } from "../crawl-session";

const api = vi.hoisted(() => ({
  fetchTemplates: vi.fn(),
  fetchTemplate: vi.fn(),
  fetchCrawlStatus: vi.fn(),
  startCrawl: vi.fn(),
  stopCrawl: vi.fn(),
}));
vi.mock("./api", () => api);

const { default: RunPage } = await import("./RunPage");

afterEach(() => {
  vi.clearAllMocks();
});

function pending() {
  return new Promise(() => {});
}

describe("RunPage", () => {
  it("cancels its loads when it leaves the screen, so a late reply sets no state", () => {
    api.fetchTemplates.mockImplementation(pending);
    api.fetchCrawlStatus.mockImplementation(pending);

    const { unmount } = render(<RunPage state={INITIAL_STATE} metrics={{}} />);
    const [templatesSignal] = api.fetchTemplates.mock.calls[0];
    const [statusSignal] = api.fetchCrawlStatus.mock.calls[0];
    unmount();

    expect(templatesSignal.aborted).toBe(true);
    expect(statusSignal.aborted).toBe(true);
  });

  it("lists the blueprints and loads the first one", async () => {
    api.fetchTemplates.mockResolvedValue({ templates: ["alpha.json", "beta.json"] });
    api.fetchTemplate.mockResolvedValue({ content: { stop_conditions: { max_nodes: 10 } } });
    api.fetchCrawlStatus.mockResolvedValue({ running: false, llm_calls: null });

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect(await screen.findByRole("option", { name: "beta.json" })).toBeTruthy();
    await waitFor(() => {
      expect(api.fetchTemplate).toHaveBeenCalledWith("alpha.json", expect.any(AbortSignal));
    });
  });

  it("says why the last crawl failed", async () => {
    const message = "The crawl of alpha.json stopped. The backend log has the details.";
    api.fetchTemplates.mockResolvedValue({ templates: ["alpha.json"] });
    api.fetchTemplate.mockResolvedValue({ content: {} });
    api.fetchCrawlStatus.mockResolvedValue({ running: false, last_error: { error_type: "OSError", message } });

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  it("says why the blueprint list could not load", async () => {
    api.fetchTemplates.mockRejectedValue(new Error("The API is not reachable."));
    api.fetchCrawlStatus.mockImplementation(pending);

    render(<RunPage state={INITIAL_STATE} metrics={{}} />);

    expect(await screen.findByText(/The API is not reachable\./)).toBeTruthy();
  });
});
