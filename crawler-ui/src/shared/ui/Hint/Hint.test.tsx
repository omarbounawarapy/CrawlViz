import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { Hint } from "./Hint";

afterEach(cleanup);

describe("Hint", () => {
  it("opens from the keyboard and closes on Escape", () => {
    render(
      <Hint text="Explained.">
        <span>Term</span>
      </Hint>,
    );
    const trigger = screen.getByRole("button", { name: "Term" });
    fireEvent.focus(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe("Explained.");
    expect(trigger.getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("stays open through a tap, whose emulated hover and focus come before its click", () => {
    render(
      <Hint text="Explained.">
        <span>Term</span>
      </Hint>,
    );
    const trigger = screen.getByRole("button", { name: "Term" });
    fireEvent.mouseEnter(trigger);
    fireEvent.focus(trigger);
    fireEvent.click(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe("Explained.");
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
