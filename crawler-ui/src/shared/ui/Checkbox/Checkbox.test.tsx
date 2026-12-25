import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { axeViolations } from "../../../test/axe";
import { Checkbox } from "./Checkbox";

it("is named by its words, which tick it too", () => {
  const onChange = vi.fn();
  render(
    <Checkbox checked={false} onChange={onChange}>
      No limit
    </Checkbox>,
  );
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "No limit" }).checked).toBe(false);
  fireEvent.click(screen.getByText("No limit"));
  expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
});

it("goes by its aria-label when it has one", async () => {
  const { container } = render(
    <>
      <Checkbox checked aria-label="Obey robots.txt" onChange={vi.fn()}>
        <span aria-hidden="true">On</span>
      </Checkbox>
      <Checkbox checked aria-label="Compare isi" onChange={vi.fn()} />
    </>,
  );
  expect(screen.getByRole("checkbox", { name: "Obey robots.txt" })).toBeTruthy();
  expect(screen.getByRole("checkbox", { name: "Compare isi" })).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
});
