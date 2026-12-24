/**
 * The data feature's calls to the API: the extracted records, read-only. Every read takes a
 * signal, so a newer request can cancel the one it replaces.
 */
import { request, requestText } from "../../shared/api";

export interface DatasetRun {
  run_id: string;
  records: number;
  last_saved_at: string;
}

/** The records of one site and blueprint; its runs come newest first. */
export interface Dataset {
  dataset_id: string;
  blueprint_name: string;
  site: string;
  records: number;
  runs: DatasetRun[];
}

export interface RecordPage {
  /** How many records there are in all, not on this page. */
  total: number;
  records: Record<string, unknown>[];
}

export type ExportFormat = "csv" | "jsonl";

const datasetPath = (datasetId: string) => `/api/v2/datasets/${encodeURIComponent(datasetId)}`;

const ofRun = (params: Record<string, string>, runId: string | null) =>
  new URLSearchParams(runId ? { ...params, run_id: runId } : params).toString();

export const fetchDatasets = (signal?: AbortSignal) =>
  request<{ datasets: Dataset[] }>("GET", "/api/v2/datasets", { signal }).then((reply) => reply.datasets);

export const fetchRecords = (
  datasetId: string,
  runId: string | null,
  limit: number,
  offset: number,
  signal?: AbortSignal,
) =>
  request<RecordPage>(
    "GET",
    `${datasetPath(datasetId)}/records?${ofRun({ limit: String(limit), offset: String(offset) }, runId)}`,
    { signal },
  );

/** Every record of the dataset, or of one run of it, as the text of a file. */
export const fetchDatasetExport = (datasetId: string, runId: string | null, format: ExportFormat) =>
  requestText("GET", `${datasetPath(datasetId)}/export?${ofRun({ format }, runId)}`);
