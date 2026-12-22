import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DataExplorer from "./DataExplorer";
import { fetchValidationCrawls, fetchValidationSample, fetchValidationTables } from "./api";

vi.mock("./api", () => ({
  fetchValidationTables: vi.fn(),
  fetchValidationCrawls: vi.fn(),
  fetchValidationSample: vi.fn(),
}));

const PER_PAGE = 25;
const page = (table, offset) => ({
  rows: Array.from({ length: PER_PAGE }, (_, i) => ({
    id: `${table}-${offset + i}`,
    title: `${table} record ${offset + i}`,
    url: `https://example.org/${table}/${offset + i}`,
    paragraphs: JSON.stringify(["One paragraph."]),
  })),
  count: PER_PAGE,
});
const choose = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openTable = async (table) => {
  await screen.findByRole("option", { name: table });
  choose("Dataset", table);
};

describe("DataExplorer", () => {
  beforeEach(() => {
    fetchValidationTables.mockResolvedValue({ tables: ["courses", "staff"] });
    fetchValidationCrawls.mockImplementation((table) =>
      Promise.resolve({ crawls: [{ crawl_id: `${table}-run`, last_seen: "not a date", count: 3 }] }),
    );
    fetchValidationSample.mockImplementation((table, _crawl, _limit, offset) => Promise.resolve(page(table, offset)));
  });
  afterEach(() => vi.resetAllMocks());

  it("lists a dataset's records and pages through them", async () => {
    render(<DataExplorer />);
    await screen.findByRole("option", { name: "courses" });
    expect(fetchValidationSample).not.toHaveBeenCalled();
    await openTable("courses");
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "courses record 25" })).toBeTruthy();
    expect(screen.getByText("26–50")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
  });

  it("goes back to the first page when the run or the dataset changes", async () => {
    render(<DataExplorer />);
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("26–50");
    choose("Run", "courses-run");
    expect(await screen.findByText("1–25")).toBeTruthy();
    expect(fetchValidationSample.mock.lastCall.slice(0, 4)).toEqual(["courses", "courses-run", PER_PAGE, 0]);
    choose("Dataset", "staff");
    expect(await screen.findByRole("heading", { name: "staff record 0" })).toBeTruthy();
    expect(fetchValidationSample.mock.lastCall.slice(0, 4)).toEqual(["staff", null, PER_PAGE, 0]);
  });

  it("shows no records once no dataset is chosen", async () => {
    render(<DataExplorer />);
    await openTable("courses");
    await screen.findByRole("heading", { name: "courses record 0" });
    choose("Dataset", "");
    expect(screen.queryByRole("heading", { name: "courses record 0" })).toBeNull();
    expect(screen.getByText("No dataset chosen.")).toBeTruthy();
  });

  it("says what failed and loads the records on Try again", async () => {
    fetchValidationSample.mockRejectedValueOnce(new Error("disk is gone"));
    render(<DataExplorer />);
    await openTable("courses");
    expect((await screen.findByRole("alert")).textContent).toMatch(/disk is gone/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens a stored page that is also in the graph", async () => {
    const node = { url: "https://example.org/courses/0", llm_score: 87 };
    const onOpenNode = vi.fn();
    render(<DataExplorer graphNodes={new Map([["n", node]])} onOpenNode={onOpenNode} />);
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Open in graph: courses record 0" }));
    await waitFor(() => expect(onOpenNode).toHaveBeenCalledWith(node));
  });
});
