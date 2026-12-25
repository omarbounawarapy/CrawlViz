import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import PresetsPanel from "./PresetsPanel";

vi.mock("../api");

const settings = (minDelay: number) => ({ fetch: { min_delay: minDelay } });
const PRESETS = {
  builtin: { gentle: settings(5) },
  labels: { gentle: "Gentler on a site" },
  descriptions: { gentle: "Slow and kind." },
  user: { mine: settings(3) } as Record<string, ReturnType<typeof settings>>,
  goals: {},
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.fetchPresets).mockResolvedValue(PRESETS);
});

async function show(draft = settings(1)) {
  const onMerge = vi.fn();
  render(<PresetsPanel onMerge={onMerge} saved={settings(1)} draft={draft} fields={[]} />);
  await screen.findByText("mine");
  return onMerge;
}

const chooseFile = (text: string) => {
  const file = new File([text], "mine.json", { type: "application/json" });
  // jsdom's File has no text().
  Object.defineProperty(file, "text", { value: () => Promise.resolve(text) });
  fireEvent.change(screen.getByLabelText("Import settings file"), { target: { files: [file] } });
};

describe("presets", () => {
  it("shows a built-in one under its label, with what it would change", async () => {
    await show();
    expect(screen.getByText("Slow and kind.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "What changes in preset Gentler on a site" }));
    expect(screen.getByRole("list", { name: "Changes made by Gentler on a site" }).textContent).toMatch(/1 → 5/);
  });

  it("puts one into the draft, and says so when it changes nothing", async () => {
    const onMerge = await show(settings(3));
    fireEvent.click(screen.getByRole("button", { name: "Apply preset mine" }));
    expect(await screen.findByText(/changes nothing/)).toBeTruthy();
    expect(onMerge).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply preset Gentler on a site" }));
    expect(onMerge).toHaveBeenCalledWith(settings(5));
  });

  it("saves the stored settings under a new name", async () => {
    vi.mocked(api.savePreset).mockResolvedValue({ saved: "polite" });
    await show();
    const name = screen.getByLabelText<HTMLInputElement>("New preset name");
    fireEvent.change(name, { target: { value: " polite " } });
    fireEvent.click(screen.getByRole("button", { name: "Save stored settings as preset" }));
    expect(await screen.findByText("Saved the stored settings as “polite”.")).toBeTruthy();
    expect(api.savePreset).toHaveBeenCalledWith("polite");
    await waitFor(() => {
      expect(name.value).toBe("");
    });
  });

  it("drops a deleted one from the list; a built-in one cannot be deleted", async () => {
    vi.mocked(api.deletePreset).mockResolvedValue({ removed: "mine" });
    await show();
    expect(screen.queryByRole("button", { name: "Delete preset Gentler on a site" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete preset mine" }));
    vi.mocked(api.fetchPresets).mockResolvedValue({ ...PRESETS, user: {} });
    fireEvent.click(screen.getByRole("button", { name: /^Confirm delete/ }));
    await waitFor(() => {
      expect(screen.queryByText("mine")).toBeNull();
    });
  });

  it("says why they did not load", async () => {
    vi.mocked(api.fetchPresets).mockRejectedValue(new Error("Cannot reach the backend."));
    render(<PresetsPanel onMerge={vi.fn()} saved={settings(1)} draft={settings(1)} fields={[]} />);
    expect(await screen.findByText("Cannot reach the backend.")).toBeTruthy();
  });
});

describe("a chosen file", () => {
  it("puts its settings into the draft, as this version names them", async () => {
    vi.mocked(api.validateConfig).mockResolvedValue({ valid: true, errors: [], values: settings(4) });
    const onMerge = await show();
    chooseFile(JSON.stringify({ schema_version: 1, ...settings(4) }));
    expect(await screen.findByText(/mine\.json is in your draft/)).toBeTruthy();
    expect(onMerge).toHaveBeenCalledWith(settings(4));
  });

  it("adds the presets it holds to the list", async () => {
    vi.mocked(api.importPresets).mockResolvedValue({ imported: ["mine 2"] });
    const onMerge = await show();
    vi.mocked(api.fetchPresets).mockResolvedValue({ ...PRESETS, user: { ...PRESETS.user, "mine 2": settings(3) } });
    chooseFile(JSON.stringify({ schema_version: 2, presets: { mine: settings(3) } }));
    expect(await screen.findByText("Added to your presets: mine 2.")).toBeTruthy();
    expect(await screen.findByText("mine 2")).toBeTruthy();
    expect(onMerge).not.toHaveBeenCalled();
  });

  it.each([
    ["{", "That file is not valid JSON."],
    ["[1]", "That file holds no settings. Choose a file exported from this page."],
  ])("is refused when it holds %s", async (text, problem) => {
    const onMerge = await show();
    chooseFile(text);
    expect(await screen.findByText(problem)).toBeTruthy();
    expect(api.validateConfig).not.toHaveBeenCalled();
    expect(onMerge).not.toHaveBeenCalled();
  });

  it("is refused with the settings that cannot be used", async () => {
    const errors = [{ path: "fetch.min_delay", message: "must be a number" }];
    vi.mocked(api.validateConfig).mockResolvedValue({ valid: false, errors });
    const onMerge = await show();
    chooseFile('{"fetch": {"min_delay": "x"}}');
    expect(await screen.findByText("fetch.min_delay: must be a number")).toBeTruthy();
    expect(onMerge).not.toHaveBeenCalled();
  });
});
