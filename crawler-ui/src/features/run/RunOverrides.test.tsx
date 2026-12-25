import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { loadSettings } from "../config";
import { RunOverrides } from "./RunOverrides";

vi.mock("../config/loadSettings");

const schema = {
  properties: { fetch: { $ref: "#/$defs/FetchConfig" } },
  $defs: {
    FetchConfig: {
      type: "object",
      properties: { min_delay: { type: "number", minimum: 0, default: 1, description: "Seconds between requests." } },
    },
  },
};
const INITIAL = { fetch: { min_delay: 4 } };
const defaults = { fetch: { min_delay: 1 } };

const toggle = () => fireEvent.click(screen.getByRole("button", { name: /settings for this run/ }));
const showMinDelay = () => fireEvent.change(screen.getByRole("searchbox"), { target: { value: "min delay" } });

describe("RunOverrides", () => {
  beforeEach(() => {
    vi.mocked(loadSettings).mockResolvedValue({ schema, saved: defaults, defaults });
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists the settings this run uses that are not the defaults, and where each comes from", async () => {
    vi.mocked(loadSettings).mockResolvedValue({ schema, saved: { fetch: { min_delay: 3 } }, defaults });
    render(<RunOverrides onPatch={vi.fn()} />);
    expect((await screen.findByText(/One setting differs/)).closest("details")?.textContent).toMatch(
      /Min delay: 3 \(saved, default 1\)/,
    );

    toggle();
    showMinDelay();
    fireEvent.change(await screen.findByLabelText(/^Min delay/), { target: { value: "2" } });
    expect(await screen.findByText(/Min delay: 2 \(this run, default 1\)/)).toBeTruthy();
    expect(screen.getAllByText("this run").length).toBeGreaterThan(0);
  });

  it("reports only what was changed, keeps it while closed, and clears it", async () => {
    const onPatch = vi.fn();
    render(<RunOverrides onPatch={onPatch} />);
    toggle();
    await screen.findByRole("searchbox");
    showMinDelay();
    fireEvent.change(await screen.findByLabelText(/^Min delay/), { target: { value: "2.5" } });
    await waitFor(() => {
      expect(onPatch).toHaveBeenLastCalledWith({ fetch: { min_delay: 2.5 } });
    });

    toggle();
    expect(screen.getByRole("button", { name: /\(1 changed\)/ })).toBeTruthy();
    toggle();
    fireEvent.click(screen.getByRole("button", { name: "Clear overrides" }));
    await waitFor(() => {
      expect(onPatch).toHaveBeenLastCalledWith({});
    });
    expect(loadSettings).toHaveBeenCalledTimes(1);
  });

  it("says why the settings did not load and loads them on Try again", async () => {
    vi.mocked(loadSettings).mockRejectedValueOnce(new Error("Cannot reach the backend."));
    render(<RunOverrides onPatch={vi.fn()} />);
    toggle();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Cannot reach the backend/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("searchbox")).toBeTruthy();
  });

  it("begins with the settings of an earlier run, also before the panel has loaded, and clears them", async () => {
    const onPatch = vi.fn();
    render(<RunOverrides onPatch={onPatch} initial={INITIAL} />);
    expect(onPatch).toHaveBeenLastCalledWith(INITIAL);
    expect(await screen.findByText(/1 setting overridden/)).toBeTruthy();
    expect(onPatch).toHaveBeenLastCalledWith(INITIAL);
    fireEvent.click(screen.getByRole("button", { name: "Clear overrides" }));
    await waitFor(() => {
      expect(onPatch).toHaveBeenLastCalledWith({});
    });
  });
});
