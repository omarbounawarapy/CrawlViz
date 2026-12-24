import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { axeViolations, orphanLabels } from "../../../test/axe";
import { Field } from "../Field/Field";
import { TextArea } from "./TextArea";

it("takes its name, description and error from the field around it", async () => {
  const { container } = render(
    <Field label="Rules" error="Enter at least one rule.">
      <TextArea rows={4} code />
    </Field>,
  );
  const box = screen.getByRole("textbox", { name: "Rules" });
  expect(box.getAttribute("aria-invalid")).toBe("true");
  expect(box.getAttribute("aria-describedby")).toBe(screen.getByText("Enter at least one rule.").id);
  expect(orphanLabels(container)).toEqual([]);
  expect(await axeViolations(container)).toEqual([]);
});

it("is not marked invalid without a problem", () => {
  render(<TextArea aria-label="Notes" />);
  expect(screen.getByRole("textbox", { name: "Notes" }).hasAttribute("aria-invalid")).toBe(false);
});
