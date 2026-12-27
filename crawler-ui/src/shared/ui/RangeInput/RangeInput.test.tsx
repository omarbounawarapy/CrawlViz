import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { axeViolations } from "../../../test/axe";
import { RangeInput } from "./RangeInput";

it("hands over a number, and is read out in words", async () => {
  const onChange = vi.fn();
  const { container } = render(
    <RangeInput
      aria-label="Share"
      value={0.4}
      min={0}
      max={1}
      step={0.01}
      valueText="40 percent"
      onChange={onChange}
    />,
  );
  const slider = screen.getByRole("slider", { name: "Share" });
  expect(slider.getAttribute("aria-valuetext")).toBe("40 percent");
  fireEvent.change(slider, { target: { value: "0.55" } });
  expect(onChange).toHaveBeenCalledExactlyOnceWith(0.55);
  expect(await axeViolations(container)).toEqual([]);
});
