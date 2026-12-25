import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DataExplorer from "./DataExplorer";
import { fetchDatasetExport, fetchDatasets, fetchRecords } from "./api";

vi.mock("./api", () => ({
  fetchDatasets: vi.fn(),
  fetchRecords: vi.fn(),
  fetchDatasetExport: vi.fn(),
}));

const PER_PAGE = 25;
const TOTAL = 60;
const dataset = (id) => ({
  dataset_id: id,
  blueprint_name: id,
  site: "example.org",
  records: TOTAL,
  runs: [{ run_id: `${id}-run`, last_saved_at: "not a date", records: 3 }],
});
const page = (table, offset) => ({
  records: Array.from({ length: PER_PAGE }, (_, i) => ({
    id: `${table}-${offset + i}`,
    title: `${table} record ${offset + i}`,
    url: `https://example.org/${table}/${offset + i}`,
    paragraphs: JSON.stringify(["One paragraph."]),
  })),
  total: TOTAL,
});
const choose = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openTable = async (table) => {
  await screen.findByRole("option", { name: `${table} · example.org` });
  choose("Dataset", table);
};

describe("DataExplorer", () => {
  beforeEach(() => {
    fetchDatasets.mockResolvedValue([dataset("courses"), dataset("staff")]);
    fetchRecords.mockImplementation((table, _run, _limit, offset) => Promise.resolve(page(table, offset)));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.resetAllMocks());

  it("lists a dataset's records and pages through them", async () => {
    render(<DataExplorer />);
    await screen.findByRole("option", { name: "courses · example.org" });
    expect(fetchRecords).not.toHaveBeenCalled();
    await openTable("courses");
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "courses record 25" })).toBeTruthy();
    expect(screen.getByText("Showing 26 to 50 of 60 records.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
  });

  it("goes back to the first page when the run or the dataset changes", async () => {
    render(<DataExplorer />);
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("26 to 50");
    choose("Run", "courses-run");
    expect(await screen.findByText("1 to 25")).toBeTruthy();
    expect(fetchRecords.mock.lastCall.slice(0, 4)).toEqual(["courses", "courses-run", PER_PAGE, 0]);
    choose("Dataset", "staff");
    expect(await screen.findByRole("heading", { name: "staff record 0" })).toBeTruthy();
    expect(fetchRecords.mock.lastCall.slice(0, 4)).toEqual(["staff", null, PER_PAGE, 0]);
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
    fetchRecords.mockRejectedValueOnce(new Error("disk is gone"));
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

  it("does not page past the last record", async () => {
    fetchRecords.mockResolvedValue({ ...page("courses", 0), total: PER_PAGE });
    render(<DataExplorer />);
    await openTable("courses");
    expect((await screen.findByRole("button", { name: "Next" })).disabled).toBe(true);
  });

  it("exports the dataset, or the chosen run of it, to a named file", async () => {
    fetchDatasetExport.mockResolvedValue("title\n");
    let saved;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
      saved = this.download;
    });
    render(<DataExplorer />);
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(saved).toBe("courses-example.org.csv"));
    expect(fetchDatasetExport).toHaveBeenCalledWith("courses", null, "csv");
    choose("Run", "courses-run");
    fireEvent.click(await screen.findByRole("button", { name: "Export JSONL" }));
    await waitFor(() => expect(saved).toBe("courses-example.org-courses-run.jsonl"));
    expect(fetchDatasetExport).toHaveBeenLastCalledWith("courses", "courses-run", "jsonl");
  });

  it("says why an export failed", async () => {
    fetchDatasetExport.mockRejectedValue(new Error("The backend is gone."));
    render(<DataExplorer />);
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The file could not be made. The backend is gone.");
  });

  it("shows the score a page got, and none for a page the LLM did not rate", async () => {
    const [rated, unrated] = page("courses", 0).records;
    fetchRecords.mockResolvedValue({
      total: 2,
      records: [
        { ...rated, llm_score: 0 },
        { ...unrated, llm_score: null },
      ],
    });
    render(<DataExplorer />);
    await openTable("courses");
    await screen.findByRole("heading", { name: "courses record 0" });
    expect(screen.getAllByTitle(/relevance score/).map((mark) => mark.textContent)).toEqual(["0 / 100"]);
  });
});
