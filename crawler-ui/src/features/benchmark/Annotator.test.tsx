import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Annotator from "./Annotator";
import { fetchAuditScore, putAuditLabel } from "./api";
import type { AuditItem } from "./replies";

vi.mock("./api", () => ({ fetchAuditScore: vi.fn(), putAuditLabel: vi.fn() }));

const item = (id: string, human_label: number | null = null): AuditItem => ({
  id,
  title: `Page ${id}`,
  excerpt: "Text",
  human_label,
});

const group = (id: string) => screen.getByRole("radiogroup", { name: `Page ${id}` });
const radio = (id: string, name: string) => within(group(id)).getByRole("radio", { name });
const titles = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
const press = (key: string) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
};

describe("Annotator", () => {
  beforeEach(() => {
    vi.mocked(putAuditLabel).mockResolvedValue({});
    vi.mocked(fetchAuditScore).mockRejectedValue(new Error("no annotated items yet"));
  });
  afterEach(() => vi.resetAllMocks());

  it("keeps the keyboard's place while only unanswered items are shown", async () => {
    render(<Annotator annotator="1" items={[item("1"), item("2", 0), item("3"), item("4")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Unanswered only" }));
    expect(titles()).toEqual(["Page 1", "Page 3", "Page 4"]);

    radio("1", "Not relevant (0)").focus();
    press("2");
    await waitFor(() => {
      expect(titles()).toEqual(["Page 3", "Page 4"]);
    });
    expect(group("3").contains(document.activeElement)).toBe(true);

    press("ArrowRight");
    expect(document.activeElement).toBe(radio("3", "Topical (1)"));
    press("1");
    press("0");
    expect(titles()).toEqual(["Page 4"]);
    expect(group("4").contains(document.activeElement)).toBe(true);
    expect(vi.mocked(putAuditLabel).mock.calls).toEqual([
      ["1", 2, "1"],
      ["3", 1, "1"],
      ["3", 1, "1"],
      ["4", 0, "1"],
    ]);
  });

  it("takes an answer back when it is not saved, and says which one", async () => {
    vi.mocked(putAuditLabel).mockRejectedValue(new Error("The disk is full."));
    render(<Annotator annotator="1" items={[item("1", 1)]} />);
    fireEvent.click(radio("1", "Target (2)"));
    expect(await screen.findByText("The answer to item 1 was not saved. The disk is full.")).toBeTruthy();
    expect(radio("1", "Topical (1)").getAttribute("aria-checked")).toBe("true");
  });

  it("goes to the next item without an answer", () => {
    render(<Annotator annotator="1" items={[item("1", 1), item("2"), item("3")]} />);
    fireEvent.click(screen.getByRole("button", { name: "Next unanswered" }));
    expect(group("2").contains(document.activeElement)).toBe(true);
    expect(screen.getByText("1 of 3 answered")).toBeTruthy();
  });

  it("scores the judge once there are answers", async () => {
    vi.mocked(fetchAuditScore).mockResolvedValue({
      n: 2,
      sampled: 3,
      agreement: 0.5,
      kappa: 0.25,
      agreement_binary: 1,
      kappa_binary: 1,
      kappa_ci: [null, null],
      relevant_precision: 1,
      relevant_recall: null,
      human_vs_annotator1: null,
      confusion: [
        [1, 0, 0],
        [0, 0, 0],
        [0, 1, 0],
      ],
    });
    render(<Annotator annotator="1" items={[item("1", 1)]} />);
    expect(
      await screen.findByText(
        "2 of 3 annotated · binary agreement 1.000 · kappa 0.250 [n/a, n/a] · relevant: precision 1.00, recall n/a",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("row", { name: "Target (2) 0 1 0" })).toBeTruthy();
  });
});
