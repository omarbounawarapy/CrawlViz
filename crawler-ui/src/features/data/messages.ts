/** The words of the Data page. */
import { formatCount, plural } from "../../shared/lib";

const records = (count: number) => `${formatCount(count)} ${plural(count, "record", "records")}`;

export const dataMessages = {
  title: "Extracted data",
  lead: "What the crawler actually stored. Choose a dataset, and one run of it if you want.",
  dataset: "Dataset",
  noDatasets: "No datasets yet",
  chooseDataset: "Choose a dataset",
  table: (id: string) => `Table ${id}`,
  run: "Run",
  allRuns: "All runs",
  runOption: (savedAt: string, count: number) => `${savedAt} · ${records(count)}`,
  perPage: "Per page",
  failed: (reason: string) => `The records could not be loaded. ${reason}`,
  retry: "Try again",
  loading: "Loading records…",
  noneChosen: "No dataset chosen.",
  noneChosenHint: "Records appear here once you choose a dataset above.",
  records: "Extracted records",
  noMatch: "No records matched.",
  range: (first: number, last: number) => `${formatCount(first)} to ${formatCount(last)}`,
  emptyRange: "0",
  showing: (range: string, total: number) => `Showing ${range} of ${records(total)}.`,
  previous: "Previous",
  next: "Next",
} as const;

export const specimenMessages = {
  untitled: "Untitled page",
  score: "The LLM's relevance score for this page",
  outOf: " / 100",
  newTab: " (opens in a new tab)",
  saved: (when: string) => `Saved ${when}`,
  openInGraph: "Open in graph",
  openPageInGraph: (title: string) => `Open in graph: ${title}`,
  fields: (count: number) => (count === 1 ? "1 field" : `All ${formatCount(count)} fields`),
  empty: "Empty",
} as const;

export const exportMessages = {
  csv: "Export CSV",
  jsonl: "Export JSONL",
  exporting: "Preparing the file…",
  wholeDataset: "Every record of the dataset, with its page address, run, score and saved time.",
  oneRun: "Every record of the chosen run, with its page address, score and saved time.",
  failed: (reason: string) => `The file could not be made. ${reason}`,
} as const;
