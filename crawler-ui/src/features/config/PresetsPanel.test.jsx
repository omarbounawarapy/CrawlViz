import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PresetsPanel from "./PresetsPanel";
import * as api from "./api";

vi.mock("./api", () => ({
  fetchPresets: vi.fn(),
  fetchConfig: vi.fn(),
  validateConfig: vi.fn(),
  replaceConfig: vi.fn(),
  deletePreset: vi.fn(),
}));

const settings = (minDelay) => ({ fetch: { min_delay: minDelay } });
const PRESETS = { builtin: { gentle: settings(5) }, user: { mine: settings(3) } };

describe("PresetsPanel", () => {
  let stored;
  beforeEach(() => {
    stored = settings(1);
    api.fetchPresets.mockResolvedValue(PRESETS);
    api.fetchConfig.mockImplementation(() => Promise.resolve(stored));
    api.validateConfig.mockResolvedValue({ valid: true, errors: [] });
    api.replaceConfig.mockImplementation((values) => Promise.resolve((stored = values)));
    api.deletePreset.mockResolvedValue({ removed: "mine" });
  });
  afterEach(() => vi.resetAllMocks());

  it("compares a preset with the imported settings after an import", async () => {
    const onChanged = vi.fn();
    render(<PresetsPanel onChanged={onChanged} />);
    fireEvent.click(await screen.findByRole("button", { name: "What changes in preset gentle" }));
    await waitFor(() => expect(screen.getByLabelText("Changes made by gentle").textContent).toMatch(/1 → 5/));

    const file = { name: "mine.json", text: () => Promise.resolve(JSON.stringify(settings(4))) };
    fireEvent.change(screen.getByLabelText("Import settings file"), { target: { files: [file] } });
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(settings(4)));
    await waitFor(() => expect(screen.getByLabelText("Changes made by gentle").textContent).toMatch(/4 → 5/));
  });

  it("drops a deleted preset from the list", async () => {
    render(<PresetsPanel onChanged={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete preset mine" }));
    api.fetchPresets.mockResolvedValue({ ...PRESETS, user: {} });
    fireEvent.click(screen.getByRole("button", { name: /^Confirm delete/ }));
    await waitFor(() => expect(screen.queryByText("mine")).toBeNull());
  });

  it("says why the presets did not load", async () => {
    api.fetchPresets.mockRejectedValue(new Error("Cannot reach the backend."));
    render(<PresetsPanel onChanged={() => {}} />);
    expect(await screen.findByText("Cannot reach the backend.")).toBeTruthy();
  });
});
