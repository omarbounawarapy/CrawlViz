import { afterEach, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { activeColors, colors } from "../shared/theme";
import ThemeSelect from "./ThemeSelect";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

it("is light until the reader chooses", () => {
  render(<ThemeSelect />);
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Theme" }).value).toBe("light");
  expect(activeColors()).toBe(colors.light);
});

it("applies the chosen theme to the page and remembers it", () => {
  render(<ThemeSelect />);
  fireEvent.change(screen.getByRole("combobox", { name: "Theme" }), { target: { value: "dark" } });
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("crawlviz-theme")).toBe("dark");
  expect(activeColors()).toBe(colors.dark);
});
