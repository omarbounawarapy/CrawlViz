import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import RunOverrides from "./RunOverrides";
import { fetchConfig, fetchConfigDefaults, fetchConfigSchema } from "../config";

vi.mock("../config", async (importOriginal) => ({
  ...(await importOriginal()),
  fetchConfig: vi.fn(),
  fetchConfigDefaults: vi.fn(),
  fetchConfigSchema: vi.fn(),
}));

const schema = {
  properties: { fetch: { $ref: "#/$defs/FetchConfig" } },
  $defs: {
    FetchConfig: {
      type: "object",
      properties: { min_delay: { type: "number", minimum: 0, default: 1, description: "Seconds between requests." } },
    },
  },
};
const defaults = { fetch: { min_delay: 1 } };

const toggle = () => fireEvent.click(screen.getByRole("button", { name: /settings for this run/ }));
const showMinDelay = () => fireEvent.change(screen.getByRole("searchbox"), { target: { value: "min delay" } });

describe("RunOverrides", () => {
  beforeEach(() => {
    fetchConfigSchema.mockResolvedValue(schema);
    fetchConfig.mockResolvedValue(defaults);
    fetchConfigDefaults.mockResolvedValue(defaults);
  });
  afterEach(() => vi.resetAllMocks());

  it("loads the settings only once it is opened", async () => {
    render(<RunOverrides onPatch={() => {}} />);
    expect(fetchConfig).not.toHaveBeenCalled();
    toggle();
    expect(await screen.findByRole("searchbox")).toBeTruthy();
  });

  it("reports only what was changed, keeps it while closed, and clears it", async () => {
    const onPatch = vi.fn();
    render(<RunOverrides onPatch={onPatch} />);
    toggle();
    await screen.findByRole("searchbox");
    showMinDelay();
    fireEvent.change(await screen.findByLabelText(/^Min delay/), { target: { value: "2.5" } });
    await waitFor(() => expect(onPatch).toHaveBeenLastCalledWith({ fetch: { min_delay: 2.5 } }));

    toggle();
    expect(screen.getByRole("button", { name: /\(1 changed\)/ })).toBeTruthy();
    toggle();
    fireEvent.click(screen.getByRole("button", { name: "Clear overrides" }));
    await waitFor(() => expect(onPatch).toHaveBeenLastCalledWith({}));
    expect(fetchConfig).toHaveBeenCalledTimes(1);
  });

  it("says why the settings did not load and loads them on Try again", async () => {
    fetchConfig.mockRejectedValueOnce(new Error("Cannot reach the backend."));
    render(<RunOverrides onPatch={() => {}} />);
    toggle();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Cannot reach the backend/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("searchbox")).toBeTruthy();
  });
});
