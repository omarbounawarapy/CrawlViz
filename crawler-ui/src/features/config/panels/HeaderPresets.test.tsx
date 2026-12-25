import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { activePreset, HEADER_PRESETS } from "../headerPresets";
import HeaderPresets from "./HeaderPresets";

const presetNamed = (wanted: string) => {
  const preset = HEADER_PRESETS.find(({ name }) => name === wanted);
  if (!preset) throw new Error(`no header set ${wanted}`);
  return preset;
};
const chrome = presetNamed("Desktop Chrome");
const firefox = presetNamed("Desktop Firefox");

function showAndChooseFirefox() {
  const onApply = vi.fn();
  render(<HeaderPresets fetch={chrome.values} onApply={onApply} />);
  fireEvent.click(screen.getByRole("radio", { name: /Desktop Firefox/ }));
  return onApply;
}

describe("header sets", () => {
  it("previews the fields a set would change before applying it", () => {
    const onApply = showAndChooseFirefox();
    expect(onApply).not.toHaveBeenCalled();
    const preview = screen.getByRole("region", { name: "Preview of Desktop Firefox" });
    expect(preview.textContent).toContain("Desktop Firefox changes 2 fields:");
    fireEvent.click(screen.getByRole("button", { name: "Apply to draft" }));
    expect(onApply).toHaveBeenCalledWith(firefox.values);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("cancels a preview without touching the draft", () => {
    const onApply = showAndChooseFirefox();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("radio", { name: /Desktop Chrome/ }).getAttribute("aria-checked")).toBe("true");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("marks the set the fields hold, and keeps one tab stop when they hold none", () => {
    expect(activePreset(chrome.values)?.name).toBe("Desktop Chrome");
    render(<HeaderPresets fetch={{ ...chrome.values, accept_language: "fr" }} onApply={vi.fn()} />);
    const cards = screen.getAllByRole("radio");
    expect(cards.filter((card) => card.getAttribute("aria-checked") === "true")).toHaveLength(0);
    expect(cards.map(({ tabIndex }) => tabIndex)).toEqual([0, -1, -1, -1, -1]);
    expect(screen.getByText(/^Custom headers\./)).toBeTruthy();
  });
});
