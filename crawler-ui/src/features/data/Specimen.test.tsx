import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test/axe";
import { Specimen } from "./Specimen";
import { fieldsOf, type StoredRecord } from "./storedRecord";

const PROSE = "A paragraph that is long enough to be read as prose and not as a byline or as a header of the page.";
const RECORD: StoredRecord = {
  id: "1",
  url: "https://example.org/a",
  title: "",
  name: "Tides",
  created_at: "not a date",
  llm_score: null,
  paragraphs: JSON.stringify(["By someone", PROSE]),
  categories: JSON.stringify(["sea"]),
  authors: JSON.stringify([{ name: "Ada" }]),
  year: 1912,
  note: null,
};

const show = (record = RECORD) =>
  render(<Specimen record={record} fields={fieldsOf([record])} page={undefined} onOpenPage={vi.fn()} />);

describe("Specimen", () => {
  it("shows a record's name, its first real paragraph and what it holds", async () => {
    const { container } = show();
    expect(screen.getByRole("heading", { name: "Tides" })).toBeTruthy();
    expect(screen.getAllByText(PROSE)[0]?.tagName).toBe("P");
    expect(screen.getByText("2 paragraphs · 1 category · 1 author · Saved not a date")).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows each field by what is in it", () => {
    show();
    fireEvent.click(screen.getByText("All 6 fields"));
    const shown = screen.getAllByRole("definition").map((field) => field.textContent);
    expect(shown).toEqual([
      "Tides",
      `By someone${PROSE}`,
      "sea",
      expect.stringContaining('"name": "Ada"'),
      "1912",
      "Empty",
    ]);
  });

  it("names a record without a title by its address", () => {
    show({ url: "https://example.org/a" });
    expect(screen.getByRole("heading", { name: "https://example.org/a" })).toBeTruthy();
  });
});
