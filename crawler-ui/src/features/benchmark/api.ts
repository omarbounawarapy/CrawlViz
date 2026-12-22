/**
 * The benchmark feature's calls to the API: the protocol overview, recorded runs, curves,
 * frozen graphs, the human audit and the benchmark job runner. Reads take the signal
 * `useApiResource` hands them, so a load is cancelled when its screen goes away.
 */
import { request } from "../../shared/api";

/** A JSON reply the screens read field by field; typed precisely once the OpenAPI types are generated. */
export type JsonObject = Record<string, unknown>;

const GRAPH_NODE_LIMIT = 300;

const query = (values: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)])).toString();

export const fetchBenchmarkOverview = (signal?: AbortSignal) =>
  request<JsonObject>("GET", "/benchmark/overview", { signal });

export const fetchBenchmarkRuns = (signal?: AbortSignal) => request<JsonObject[]>("GET", "/benchmark/runs", { signal });

export const fetchBenchmarkRun = (name: string, signal?: AbortSignal) =>
  request<JsonObject | null>("GET", `/benchmark/runs/${encodeURIComponent(name)}`, { signal });

export const fetchBenchmarkCurves = (minGrade: number, signal?: AbortSignal) =>
  request<JsonObject>("GET", `/benchmark/curves?${query({ min_grade: minGrade })}`, { signal });

export const fetchBenchmarkGraph = (name: string, maxDepth: number, signal?: AbortSignal) =>
  request<JsonObject>("GET", `/benchmark/graph?${query({ name, max_depth: maxDepth, limit: GRAPH_NODE_LIMIT })}`, {
    signal,
  });

export const fetchBenchmarkPage = (graph: string, page: string, signal?: AbortSignal) =>
  request<JsonObject>("GET", `/benchmark/page?${query({ graph, name: page })}`, { signal });

export const fetchAudit = (annotator: string, signal?: AbortSignal) =>
  request<JsonObject>("GET", `/benchmark/audit?${query({ annotator })}`, { signal });

export const putAuditLabel = (id: string, humanLabel: number | null, annotator: string) =>
  request<JsonObject>("PUT", `/benchmark/audit/${encodeURIComponent(id)}?${query({ annotator })}`, {
    body: { human_label: humanLabel },
  });

export const fetchAuditScore = (annotator: string, signal?: AbortSignal) =>
  request<JsonObject>("POST", `/benchmark/audit/score?${query({ annotator, source: "ui" })}`, { signal });

export const fetchBenchmarkEstimate = (budget: number, signal?: AbortSignal) =>
  request<JsonObject>("GET", `/benchmark/estimate?${query({ budget })}`, { signal });

export const startBenchmarkJob = (kind: string, args: JsonObject) =>
  request<JsonObject>("POST", "/benchmark/jobs", { body: { kind, args } });

export const fetchBenchmarkJob = (signal?: AbortSignal) =>
  request<JsonObject>("GET", "/benchmark/jobs/current", { signal });

export const stopBenchmarkJob = () => request<JsonObject>("POST", "/benchmark/jobs/stop");
