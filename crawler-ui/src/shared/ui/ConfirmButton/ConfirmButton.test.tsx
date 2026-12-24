import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { axeViolations } from "../../../test/axe";
import { ConfirmButton } from "./ConfirmButton";

afterEach(cleanup);

function show() {
  const onConfirm = vi.fn();
  const view = render(<ConfirmButton label="Delete run" confirmLabel="Confirm delete" onConfirm={onConfirm} />);
  return { ...view, onConfirm, button: screen.getByRole("button") };
}

describe("ConfirmButton", () => {
  it("asks on the first press and acts on the second", async () => {
    const { container, onConfirm, button } = show();
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(button.textContent).toBe("Confirm delete");
    expect(button.getAttribute("aria-label")).toMatch(/Press again to confirm/);
    expect(document.activeElement).toBe(button);
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(button.textContent).toBe("Delete run");
  });

  it.each([
    ["Escape", (button: HTMLElement) => fireEvent.keyDown(button, { key: "Escape" })],
    ["losing focus", (button: HTMLElement) => fireEvent.blur(button)],
  ])("is called off by %s", (_how, callOff) => {
    const { onConfirm, button } = show();
    fireEvent.click(button);
    callOff(button);
    expect(button.textContent).toBe("Delete run");
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
