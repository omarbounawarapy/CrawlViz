import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ValueSource } from "./ValueSource";

describe("ValueSource", () => {
  it.each([
    [1, 1, 1, "default", /default/],
    [3, 3, 1, "saved", /built-in default is 1/],
    [5, 3, 1, "unsaved", /saved value: 3/],
    [1, 3, 1, "unsaved", /saved value: 3/],
  ])("value %s, saved %s, default %s reads as %s", (value, saved, defaultValue, label, hint) => {
    const { container } = render(<ValueSource value={value} saved={saved} defaultValue={defaultValue} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(container.innerHTML).toMatch(hint);
  });
});
