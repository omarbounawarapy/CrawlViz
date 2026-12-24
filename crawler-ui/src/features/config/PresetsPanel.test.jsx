import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PresetsPanel from "./PresetsPanel";
import * as api from "./api";

vi.mock("./api", () => ({
  fetchPresets: vi.fn(),
  validateConfig: vi.fn(),
  importPresets: vi.fn(),
  deletePreset: vi.fn(),
}));

const settings = (minDelay) => ({ fetch: { min_delay: minDelay } });
const PRESETS = { builtin: { gentle: settings(5) }, user: { mine: settings(3) } };

const panel = (props) =>
  render(<PresetsPanel onMerge={() => {}} dirty={false} saved={settings(1)} draft={settings(1)} {...props} />);

describe("PresetsPanel", () => {
  beforeEach(() => {
    api.fetchPresets.mockResolvedValue(PRESETS);
    api.validateConfig.mockResolvedValue({ valid: true, errors: [] });
    api.deletePreset.mockResolvedValue({ removed: "mine" });
  });
  afterEach(() => vi.resetAllMocks());

  const importFile = (content) => {
    const file = { name: "mine.json", text: () => Promise.resolve(JSON.stringify(content)) };
    fireEvent.change(screen.getByLabelText("Import settings file"), { target: { files: [file] } });
  };

  it("puts the values of an imported file into the draft, as this version names them", async () => {
    const onMerge = vi.fn();
    panel({ onMerge });
    await screen.findByText("mine");
    api.validateConfig.mockResolvedValue({ valid: true, errors: [], values: settings(4) });
    importFile({ schema_version: 1, ...settings(4) });
    await waitFor(() => expect(onMerge).toHaveBeenCalledWith(settings(4)));
    expect(screen.getByText(/mine\.json is in your draft/)).toBeTruthy();
  });

  it("adds the presets of a presets file to the list", async () => {
    const onMerge = vi.fn();
    panel({ onMerge });
    await screen.findByText("mine");
    api.importPresets.mockResolvedValue({ imported: ["mine 2"] });
    api.fetchPresets.mockResolvedValue({ ...PRESETS, user: { ...PRESETS.user, "mine 2": settings(3) } });
    importFile({ schema_version: 2, presets: { mine: settings(3) } });
    expect(await screen.findByText("Added to your presets: mine 2.")).toBeTruthy();
    expect(await screen.findByText("mine 2")).toBeTruthy();
    expect(onMerge).not.toHaveBeenCalled();
  });

  it("says so when a preset changes nothing", async () => {
    const onMerge = vi.fn();
    panel({ onMerge, draft: settings(3) });
    fireEvent.click(await screen.findByRole("button", { name: "Apply preset mine" }));
    expect(await screen.findByText(/changes nothing/)).toBeTruthy();
    expect(onMerge).not.toHaveBeenCalled();
  });

  it("drops a deleted preset from the list", async () => {
    panel();
    fireEvent.click(await screen.findByRole("button", { name: "Delete preset mine" }));
    api.fetchPresets.mockResolvedValue({ ...PRESETS, user: {} });
    fireEvent.click(screen.getByRole("button", { name: /^Confirm delete/ }));
    await waitFor(() => expect(screen.queryByText("mine")).toBeNull());
  });

  it("says why the presets did not load", async () => {
    api.fetchPresets.mockRejectedValue(new Error("Cannot reach the backend."));
    panel();
    expect(await screen.findByText("Cannot reach the backend.")).toBeTruthy();
  });
});
