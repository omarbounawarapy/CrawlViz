import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settingField } from "../fixtures/settingField";
import type { SettingField } from "../settingsFields";
import FieldControl from "./FieldControl";

const NUMBER = settingField({ title: "Min delay", type: "number", unit: "s" });

function setup(field: SettingField, value: unknown) {
  const onChange = vi.fn();
  render(<FieldControl field={field} value={value} onChange={onChange} id="f" name="Min delay" describedBy="why" />);
  return { onChange, box: screen.getByRole<HTMLInputElement>("textbox", { name: "Min delay" }) };
}

describe("FieldControl number box", () => {
  it("reports a typed number, reads the comma as a decimal mark, and shows the unit", () => {
    const { onChange, box } = setup(NUMBER, 1);
    fireEvent.change(box, { target: { value: "0,3" } });
    expect(onChange).toHaveBeenLastCalledWith(0.3);
    expect(screen.getByText("s")).toBeTruthy();
    expect(box.getAttribute("aria-describedby")).toContain("why");
  });

  it("reports an empty box as an empty string for a field that needs a value", () => {
    const { onChange, box } = setup(NUMBER, 1);
    fireEvent.change(box, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("reports an empty box as null for a nullable field", () => {
    const { onChange, box } = setup({ ...NUMBER, nullable: true }, 1);
    fireEvent.change(box, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("shows an empty value as an empty box", () => {
    const { box } = setup(NUMBER, "");
    expect(box.value).toBe("");
  });

  it("does not report text that is not a number, and says what to type", () => {
    const { onChange, box } = setup({ ...NUMBER, type: "integer" }, 4);
    fireEvent.change(box, { target: { value: "abc" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Enter a whole number, like 12.")).toBeTruthy();
  });
});

describe("FieldControl percentage slider", () => {
  const FRACTION = settingField({ widget: "slider", title: "Threshold", type: "number", minimum: 0, maximum: 1 });

  it("types a percentage and stores the fraction", () => {
    const onChange = vi.fn();
    render(<FieldControl field={FRACTION} value={0.25} onChange={onChange} id="f" />);
    const box = screen.getByRole<HTMLInputElement>("textbox");
    expect(box.value).toBe("25");
    fireEvent.change(box, { target: { value: "40" } });
    expect(onChange).toHaveBeenLastCalledWith(0.4);
  });

  it("lets the box be emptied to retype, without snapping back to 0", () => {
    const onChange = vi.fn();
    const { rerender } = render(<FieldControl field={FRACTION} value={0.25} onChange={onChange} id="f" />);
    const box = screen.getByRole<HTMLInputElement>("textbox");
    fireEvent.change(box, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
    rerender(<FieldControl field={FRACTION} value="" onChange={onChange} id="f" />);
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("");
  });
});

describe("FieldControl maps", () => {
  const show = (widget: string, value: Record<string, unknown>, saved = value) => {
    const onChange = vi.fn();
    render(
      <FieldControl
        field={settingField({ widget, title: "Map" })}
        value={value}
        saved={saved}
        onChange={onChange}
        id="f"
      />,
    );
    return onChange;
  };

  it("removes a header, whose name people choose", () => {
    const onChange = show("headers", { "X-Team": "blue", "X-Old": "1" });
    fireEvent.click(screen.getByRole("button", { name: "Remove X-Old" }));
    expect(onChange).toHaveBeenLastCalledWith({ "X-Team": "blue" });
  });

  it("keeps the old name of a header when the new one is empty or taken", () => {
    const onChange = show("headers", { "X-Team": "blue", "X-Old": "1" });
    const name = screen.getByRole<HTMLInputElement>("textbox", { name: "Header X-Old" });
    for (const refused of ["", "X-Team"]) {
      fireEvent.change(name, { target: { value: refused } });
      fireEvent.blur(name);
      expect(name.value).toBe("X-Old");
    }
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(name, { target: { value: "X-New" } });
    fireEvent.blur(name);
    expect(onChange).toHaveBeenLastCalledWith({ "X-Team": "blue", "X-New": "1" });
  });

  it("keeps a weight while its box is empty, and asks for a number", () => {
    const onChange = show("weights", { novelty: 0.2 });
    fireEvent.change(screen.getByRole("textbox", { name: "Weight for novelty" }), { target: { value: "" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Enter a number/)).toBeTruthy();
  });

  it("offers no removal where the crawler would use the default again", () => {
    show("stringmap", { groq: "https://api.test" });
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Value for groq" }).value).toBe("https://api.test");
  });

  it("adds a weight, says how to leave one out, and removes only one that is not saved", () => {
    const onChange = show("weights", { novelty: 0.2, distance: 0.3 }, { novelty: 0.2 });
    fireEvent.click(screen.getByRole("button", { name: "Remove distance" }));
    expect(onChange).toHaveBeenLastCalledWith({ novelty: 0.2 });
    expect(screen.queryByRole("button", { name: "Remove novelty" })).toBeNull();
    expect(screen.getByText(/A weight of 0 leaves its feature out/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("New feature"), { target: { value: "coverage" } });
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add feature" }));
    expect(onChange).toHaveBeenLastCalledWith({ novelty: 0.2, distance: 0.3, coverage: 0.1 });
  });
});

describe("FieldControl choices", () => {
  it("chooses between named values with the arrow keys", () => {
    const onChange = vi.fn();
    const options = [
      { label: "Fixed", value: false },
      { label: "Per page", value: true },
    ];
    const field = settingField({ widget: "segmented", title: "Cut-offs", options });
    render(<FieldControl field={field} value={false} onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Fixed" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("keeps a stored value that is no longer offered", () => {
    const field = settingField({ widget: "select", options: ["balanced"] });
    render(<FieldControl field={field} value="retired" onChange={vi.fn()} name="Strategy" />);
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Strategy" }).value).toBe("retired");
  });
});
