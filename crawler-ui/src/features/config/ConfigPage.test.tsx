import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, fireEvent, configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 8000 }); // the page renders ~150 controls; slow CI needs headroom
import schema from "./fixtures/schema.json";
import defaults from "./fixtures/defaults.json";

vi.mock("../crawl-session/api", () => ({
  fetchCrawlStatus: vi.fn(() => Promise.resolve({ running: true })),
}));

vi.mock("./api", () => ({
  fetchConfigSchema: vi.fn(() => Promise.resolve(schema)),
  fetchConfig: vi.fn(() => Promise.resolve(defaults)),
  fetchConfigDefaults: vi.fn(() => Promise.resolve(defaults)),
  saveConfig: vi.fn((patch: object) => Promise.resolve({ ...defaults, ...patch })),
  resetConfig: vi.fn(() => Promise.resolve(defaults)),
  fetchKeys: vi.fn(() => Promise.resolve({ groq: [{ id: "abc", last4: "1234", last_used: null }] })),
  fetchProviders: vi.fn(() => Promise.resolve({ groq: { models: ["m1"], keys: 1, needs_key: true } })),
  addKey: vi.fn(() => Promise.resolve({ id: "new" })),
  removeKey: vi.fn(() => Promise.resolve({ removed: "abc" })),
  patchLiveConfig: vi.fn(() => Promise.resolve({})),
  fetchPresets: vi.fn(() =>
    Promise.resolve({
      builtin: { polite: { fetch: { min_delay: 2 } } },
      labels: {},
      descriptions: {},
      user: { mine: {} },
      goals: {
        gentler: {
          label: "Gentler on a site",
          description: "Waits longer between requests.",
          values: { fetch: { min_delay: 2 } },
        },
      },
    }),
  ),
  savePreset: vi.fn(() => Promise.resolve({ saved: "x" })),
  deletePreset: vi.fn(() => Promise.resolve({ removed: "mine" })),
  exportConfig: vi.fn(() => Promise.resolve({})),
  validateConfig: vi.fn(() => Promise.resolve({ valid: true, errors: [] })),
  previewPrompt: vi.fn(() => Promise.resolve({ blocks: [], prompt: "" })),
}));

import { isClosingQuestioned } from "../../test/isClosingQuestioned";
import * as api from "./api";
import ConfigPage from "./ConfigPage";

beforeEach(() => {
  vi.clearAllMocks();
  window.location.hash = "";
});

const at = (slug: string) => {
  window.location.hash = `#/config/${slug}`;
};

const type = (control: HTMLElement, value: string) => {
  fireEvent.change(control, { target: { value } });
};

describe("ConfigPage", () => {
  it("edits a setting and saves only the changed value", async () => {
    at("fetch");
    render(<ConfigPage />);
    const delay = await screen.findByLabelText(/^Min delay/);
    type(delay, "2.5");
    expect(screen.getAllByText("unsaved").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(api.saveConfig).toHaveBeenCalledWith({ fetch: { min_delay: 2.5 } });
    });
    expect(await screen.findByText(/^Saved\. New values apply/)).toBeTruthy();
  });

  it("keeps unsaved edits while another page is open, on top of what is stored by then", async () => {
    at("fetch");
    const { unmount } = render(<ConfigPage />);
    type(await screen.findByLabelText(/^Min delay/), "2.5");
    unmount();
    expect(isClosingQuestioned()).toBe(true);

    const meanwhile = { ...defaults, fetch: { ...defaults.fetch, http_total_timeout: 9 } };
    vi.mocked(api.fetchConfig).mockResolvedValueOnce(meanwhile);
    render(<ConfigPage />);
    expect((await screen.findByLabelText<HTMLInputElement>(/^Min delay/)).value).toBe("2.5");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(api.saveConfig).toHaveBeenCalledWith({ fetch: { min_delay: 2.5 } });
    });
    await screen.findByText(/^Saved\. New values apply/);
    expect(isClosingQuestioned()).toBe(false);
  });

  it("forgets kept edits once they are reverted", async () => {
    at("fetch");
    const first = render(<ConfigPage />);
    type(await screen.findByLabelText(/^Min delay/), "2.5");
    first.unmount();
    render(<ConfigPage />);
    await screen.findByLabelText(/^Min delay/);
    fireEvent.click(screen.getByRole("button", { name: /^(Revert|Discard)/ }));
    expect(screen.getByLabelText<HTMLInputElement>(/^Min delay/).value).not.toBe("2.5");
    expect(isClosingQuestioned()).toBe(false);
  });

  it("keeps worker counts inside the schema bounds", async () => {
    at("pipelines");
    render(<ConfigPage />);
    const table = await screen.findByRole("table");
    const workers = within(table).getByLabelText("Filter workers");
    expect(workers.getAttribute("aria-valuemin")).toBe("1");
    expect(workers.getAttribute("aria-valuemax")).toBe("64");
    fireEvent.keyDown(workers, { key: "Home" });
    expect(workers.getAttribute("aria-valuenow")).toBe("1");
    expect(within(table).getByLabelText<HTMLButtonElement>("Decrease Filter workers").disabled).toBe(true);
    fireEvent.keyDown(workers, { key: "ArrowUp" });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(api.saveConfig).toHaveBeenCalledWith({ pipelines: { filter: { workers: 2 } } });
    });
  });

  it("stores no queue limit as null and a limit as a number", async () => {
    at("pipelines");
    render(<ConfigPage />);
    const table = await screen.findByRole("table");
    const none = within(table).getByLabelText<HTMLInputElement>("Filter max queue size: No limit");
    expect(none.checked).toBe(true);
    fireEvent.click(none);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(api.saveConfig).toHaveBeenCalledWith({ pipelines: { filter: { max_queue_size: 100 } } });
    });
  });

  it("shows one section at a time and marks it current", async () => {
    at("fetch");
    render(<ConfigPage />);
    await screen.findByLabelText(/^Min delay/);
    expect(screen.queryByLabelText("System prompt")).toBeNull();
    const nav = screen.getByRole("navigation", { name: "Configuration sections" });
    expect(within(nav).getByText("Fetch").getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByText("Prompts").getAttribute("aria-current")).toBeNull();
    fireEvent.click(within(nav).getByText("Prompts"));
    expect(await screen.findByLabelText("System prompt")).toBeTruthy();
    expect(window.location.hash).toBe("#/config/prompts");
  });

  it("opens on Start here, then the sections in workflow order", async () => {
    render(<ConfigPage />);
    expect(await screen.findByRole("heading", { name: "Gentler on a site" })).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Configuration sections" });
    const names = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names.slice(0, 4)).toEqual(["Start here", "Scoring cascade", "Fetch", "Priority"]);
  });

  it("says which cut-off pair percentile mode is not using, in words", async () => {
    at("scoring-cascade");
    render(<ConfigPage />);
    const thresholds = await screen.findAllByRole("slider", { name: /threshold/i });
    expect(thresholds).toHaveLength(2);
    const about = () => document.getElementById(thresholds[0]?.getAttribute("aria-describedby") ?? "")?.textContent;
    const percentiles = screen.getByRole("radio", { name: "Per-page percentiles" });
    expect(percentiles.getAttribute("aria-checked")).toBe("true");
    expect(about()).toMatch(/Not used with the current settings/);
    fireEvent.click(screen.getByRole("radio", { name: "Fixed score cut-offs" }));
    await waitFor(() => {
      expect(about()).not.toMatch(/Not used with the current settings/);
    });
  });

  it("filters settings by search across sections", async () => {
    at("scoring-cascade");
    render(<ConfigPage />);
    await screen.findByText("Scoring cascade", { selector: "h2" });
    type(screen.getByLabelText("Search settings"), "user agent");
    expect(screen.getByLabelText(/^User agent/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Min delay/)).toBeNull();
  });

  it("lists masked keys and adds one", async () => {
    at("api-keys");
    render(<ConfigPage />);
    const masked = await screen.findByText(/Key ending/);
    expect(masked.closest("code")?.textContent).toBe("••••Key ending 1234");
    type(screen.getByLabelText("API key"), "sk-new-key");
    fireEvent.click(screen.getByRole("button", { name: "Add key" }));
    await waitFor(() => {
      expect(api.addKey).toHaveBeenCalledWith("groq", "sk-new-key");
    });
  });

  it("pushes only live fields to a running crawl", async () => {
    at("fetch");
    render(<ConfigPage />);
    type(await screen.findByLabelText(/^Min delay/), "0.4");
    const apply = await screen.findByRole<HTMLButtonElement>("button", { name: "Apply live" });
    await waitFor(() => {
      expect(apply.disabled).toBe(false);
    });
    fireEvent.click(apply);
    await waitFor(() => {
      expect(api.patchLiveConfig).toHaveBeenCalledWith({ fetch: { min_delay: 0.4 } });
    });
    await waitFor(() => {
      expect(api.saveConfig).toHaveBeenCalled();
    });
  });

  it("does not say saved when the crawl took the change but saving it failed", async () => {
    vi.mocked(api.saveConfig).mockRejectedValueOnce(new Error("The settings file is read-only."));
    at("fetch");
    render(<ConfigPage />);
    type(await screen.findByLabelText(/^Min delay/), "0.4");
    const apply = await screen.findByRole<HTMLButtonElement>("button", { name: "Apply live" });
    await waitFor(() => {
      expect(apply.disabled).toBe(false);
    });
    fireEvent.click(apply);
    expect(await screen.findByText(/The settings file is read-only/)).toBeTruthy();
    expect(screen.queryByText("Saved and applied to the running crawl.")).toBeNull();
  });

  it("applies and deletes presets", async () => {
    at("presets");
    render(<ConfigPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Apply preset polite" }));
    expect((await screen.findByLabelText("Changes not saved yet")).textContent).toMatch(/Min delay: 1.* → 2/);
    expect(api.saveConfig).not.toHaveBeenCalled();
    // Deleting takes a second press; the first only arms the button.
    const del = await screen.findByRole("button", { name: "Delete preset mine" });
    fireEvent.click(del);
    expect(api.deletePreset).not.toHaveBeenCalled();
    expect(del.textContent).toBe("Confirm delete");
    fireEvent.click(del);
    await waitFor(() => {
      expect(api.deletePreset).toHaveBeenCalledWith("mine");
    });
  });

  it("saves a preset from the draft and can undo that", async () => {
    at("presets");
    render(<ConfigPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Apply preset polite" }));
    vi.mocked(api.saveConfig).mockResolvedValueOnce({ ...defaults, fetch: { ...defaults.fetch, min_delay: 2 } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText(/^Saved\. New values apply/);
    expect(api.saveConfig).toHaveBeenLastCalledWith({ fetch: { min_delay: 2 } });

    vi.mocked(api.saveConfig).mockResolvedValueOnce(defaults);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(await screen.findByText(/^Undone\./)).toBeTruthy();
    expect(api.saveConfig).toHaveBeenLastCalledWith({ fetch: { min_delay: 1 } });
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("edits a prompt in a textarea", async () => {
    at("prompts");
    render(<ConfigPage />);
    const box = await screen.findByLabelText("System prompt");
    expect(box.tagName).toBe("TEXTAREA");
  });

  it("shows what a preset changes before applying it", async () => {
    vi.mocked(api.fetchPresets).mockResolvedValueOnce({
      builtin: { gentle: { fetch: { min_delay: 5 } } },
      labels: {},
      descriptions: { gentle: "Slow and kind." },
      user: {},
      goals: {},
    });
    at("presets");
    render(<ConfigPage />);
    expect(await screen.findByText("Slow and kind.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "What changes in preset gentle" }));
    const list = await screen.findByLabelText("Changes made by gentle");
    expect(list.textContent).toMatch(/Min delay.*→.*5/);
  });

  it("says why the settings did not load, and loads them on Try again", async () => {
    vi.mocked(api.fetchConfig).mockRejectedValueOnce(new Error("Cannot reach the backend."));
    at("fetch");
    render(<ConfigPage />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be loaded\. Cannot reach the backend\./);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(/^Min delay/)).toBeTruthy();
  });

  it("suggests a fix for a risky value and applies it with one click", async () => {
    const risky = structuredClone(defaults);
    risky.fetch.min_delay = 0.2;
    risky.pipelines.fetch.workers = 8;
    vi.mocked(api.fetchConfig).mockResolvedValueOnce(risky);
    at("fetch");
    render(<ConfigPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Set the pause to 1 s" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Set the pause to 1 s" })).toBeNull();
    });
    expect(screen.getByLabelText<HTMLInputElement>(/^Min delay/).value).toBe("1");
  });
});
