import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../api";
import PromptStudio from "./PromptStudio";

vi.mock("../api");

const BUILT_IN = {
  scoring_system: "SYS",
  scoring_rules: "RULES",
  strategy_contexts: { TOPICAL: "stay", EXPLORATION: "roam" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.previewPrompt).mockResolvedValue({
    blocks: [
      { id: "system", title: "System prompt", kind: "editable", note: "n", text: "SYS" },
      { id: "output", title: "Output format", kind: "locked", note: "Parser reads this JSON shape.", text: "OUT" },
    ],
    prompt: "SYS\n\nOUT",
  });
});

function show() {
  const onChange = vi.fn();
  render(<PromptStudio prompts={{ ...BUILT_IN, scoring_system: "CHANGED" }} defaults={BUILT_IN} onChange={onChange} />);
  return onChange;
}

describe("prompt studio", () => {
  it("edits a part and restores its built-in wording", () => {
    const onChange = show();
    fireEvent.change(screen.getByLabelText("System prompt"), { target: { value: "X" } });
    expect(onChange).toHaveBeenLastCalledWith("prompts.scoring_system", "X");
    fireEvent.click(screen.getByRole("button", { name: "Restore built-in System prompt" }));
    expect(onChange).toHaveBeenLastCalledWith("prompts.scoring_system", "SYS");
  });

  it("edits the wording of the chosen focus and leaves the others", () => {
    const onChange = show();
    fireEvent.click(screen.getByRole("tab", { name: "exploration" }));
    const wording = screen.getByLabelText<HTMLTextAreaElement>("Wording for the exploration focus");
    expect(wording.value).toBe("roam");
    fireEvent.change(wording, { target: { value: "wander" } });
    expect(onChange).toHaveBeenCalledWith("prompts.strategy_contexts", { TOPICAL: "stay", EXPLORATION: "wander" });
  });

  it("shows what differs from the built-in wording", () => {
    show();
    const [changes] = screen.getAllByRole("button", { name: "Show changes" });
    if (!changes) throw new Error("no changes button");
    expect(changes.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(changes);
    expect(changes.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("figure").textContent).toMatch(/- SYS\+ CHANGED/);
  });

  it("names the fixed parts with the reason, and shows the full prompt on request", async () => {
    show();
    expect(await screen.findByText(/Parser reads this JSON shape/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show the full prompt" }));
    expect(screen.getByRole("region", { name: "Full prompt preview" }).textContent).toBe("SYSOUT");
    expect(screen.getByRole("button", { name: "Hide the full prompt" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("says why the prompt could not be put together", async () => {
    vi.mocked(api.previewPrompt).mockRejectedValue(new Error("Unknown focus."));
    show();
    expect((await screen.findByRole("alert")).textContent).toBe("Preview unavailable: Unknown focus.");
  });
});
