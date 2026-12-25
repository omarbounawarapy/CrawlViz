import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { UnreachableError } from "../../shared/api";
import { INITIAL_STATE, type CrawlPage } from "../crawl-session";
import { fetchDatasetExport, fetchDatasets, fetchRecords } from "./api";
import DataExplorer from "./DataExplorer";

vi.mock("./api");

const PER_PAGE = 25;
const TOTAL = 60;
const dataset = (id: string) => ({
  dataset_id: id,
  blueprint_name: id,
  site: "example.org",
  records: TOTAL,
  runs: [{ run_id: `${id}-run`, last_saved_at: "not a date", records: 3 }],
});
const page = (table: string, offset: number) => ({
  records: Array.from({ length: PER_PAGE }, (_, i) => String(offset + i)).map((number) => ({
    id: `${table}-${number}`,
    title: `${table} record ${number}`,
    url: `https://example.org/${table}/${number}`,
    paragraphs: JSON.stringify(["One paragraph."]),
  })),
  total: TOTAL,
});
const choose = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const show = (graphNodes = INITIAL_STATE.nodes) => {
  const onOpenNode = vi.fn();
  render(<DataExplorer graphNodes={graphNodes} onOpenNode={onOpenNode} />);
  return onOpenNode;
};
const openTable = async (table: string) => {
  await screen.findByRole("option", { name: `${table} · example.org` });
  choose("Dataset", table);
};

describe("DataExplorer", () => {
  beforeEach(() => {
    vi.mocked(fetchDatasets).mockResolvedValue([dataset("courses"), dataset("staff")]);
    vi.mocked(fetchRecords).mockImplementation((table, _run, _limit, offset) => Promise.resolve(page(table, offset)));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists a dataset's records and pages through them", async () => {
    show();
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
    show();
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("26 to 50");
    choose("Run", "courses-run");
    expect(await screen.findByText("1 to 25")).toBeTruthy();
    expect(vi.mocked(fetchRecords).mock.lastCall?.slice(0, 4)).toEqual(["courses", "courses-run", PER_PAGE, 0]);
    choose("Dataset", "staff");
    expect(await screen.findByRole("heading", { name: "staff record 0" })).toBeTruthy();
    expect(vi.mocked(fetchRecords).mock.lastCall?.slice(0, 4)).toEqual(["staff", null, PER_PAGE, 0]);
  });

  it("shows no records once no dataset is chosen", async () => {
    show();
    await openTable("courses");
    await screen.findByRole("heading", { name: "courses record 0" });
    choose("Dataset", "");
    expect(screen.queryByRole("heading", { name: "courses record 0" })).toBeNull();
    expect(screen.getByText("No dataset chosen.")).toBeTruthy();
  });

  it("says what failed and loads the records on Try again", async () => {
    vi.mocked(fetchRecords).mockRejectedValueOnce(new Error("disk is gone"));
    show();
    await openTable("courses");
    expect((await screen.findByRole("alert")).textContent).toMatch(/disk is gone/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "courses record 0" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells people to start the backend only when it did not answer", async () => {
    vi.mocked(fetchDatasets).mockRejectedValueOnce(new Error("The table is locked."));
    show();
    expect((await screen.findByRole("alert")).textContent).not.toMatch(/dev-backend/);
    vi.mocked(fetchDatasets).mockRejectedValueOnce(new UnreachableError());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Check that it is running \(make dev-backend\)/)).toBeTruthy();
  });

  it("opens a stored page that is also in the graph", async () => {
    const node: CrawlPage = {
      node_id: "n",
      parent_id: null,
      url: "https://example.org/courses/0",
      depth: 0,
      priority: 1,
      llm_score: 87,
      state: "SCORED",
      created_at: 0,
    };
    const onOpenNode = show(new Map([["n", node]]));
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Open in graph: courses record 0" }));
    await waitFor(() => {
      expect(onOpenNode).toHaveBeenCalledWith(node);
    });
  });

  it("does not page past the last record", async () => {
    vi.mocked(fetchRecords).mockResolvedValue({ ...page("courses", 0), total: PER_PAGE });
    show();
    await openTable("courses");
    expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Next" })).disabled).toBe(true);
  });

  it("exports the dataset, or the chosen run of it, to a named file", async () => {
    vi.mocked(fetchDatasetExport).mockResolvedValue("title\n");
    let saved = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      saved = this.download;
    });
    show();
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => {
      expect(saved).toBe("courses-example.org.csv");
    });
    expect(fetchDatasetExport).toHaveBeenCalledWith("courses", null, "csv");
    choose("Run", "courses-run");
    fireEvent.click(await screen.findByRole("button", { name: "Export JSONL" }));
    await waitFor(() => {
      expect(saved).toBe("courses-example.org-courses-run.jsonl");
    });
    expect(fetchDatasetExport).toHaveBeenLastCalledWith("courses", "courses-run", "jsonl");
  });

  it("says why an export failed", async () => {
    vi.mocked(fetchDatasetExport).mockRejectedValue(new Error("The backend is gone."));
    show();
    await openTable("courses");
    fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The file could not be made. The backend is gone.");
  });

  it("shows the score a page got, and none for a page the LLM did not rate", async () => {
    const { records } = page("courses", 0);
    vi.mocked(fetchRecords).mockResolvedValue({
      total: 2,
      records: [
        { ...records[0], llm_score: 0 },
        { ...records[1], llm_score: null },
      ],
    });
    show();
    await openTable("courses");
    await screen.findByRole("heading", { name: "courses record 0" });
    expect(screen.getAllByTitle(/relevance score/).map((mark) => mark.textContent)).toEqual(["0 / 100"]);
  });
});
