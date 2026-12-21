/**
 * The benchmark feature's calls to the API: the protocol overview, recorded runs, curves,
 * frozen graphs, the human audit and the benchmark job runner.
 */
import { request } from "../../shared/api";

/** A JSON reply the screens read field by field; typed precisely once the OpenAPI types are generated. */
export type JsonObject = Record<string, unknown>;

/** The annotator whose labels are read and written: the UI has one. */
const DEFAULT_ANNOTATOR = "1";
const DEFAULT_MIN_GRADE = 1;
const DEFAULT_GRAPH_DEPTH = 1;
const DEFAULT_GRAPH_NODE_LIMIT = 300;

const query = (values: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(values).map(([key, value]) => [key, String(value)])).toString();

export const fetchBenchmarkOverview = () => request<JsonObject>("GET", "/benchmark/overview");

export const fetchBenchmarkRuns = () => request<JsonObject[]>("GET", "/benchmark/runs");

export const fetchBenchmarkRun = (name: string) =>
  request<JsonObject | null>("GET", `/benchmark/runs/${encodeURIComponent(name)}`);

export const fetchBenchmarkCurves = (minGrade: number = DEFAULT_MIN_GRADE, budget?: number) =>
  request<JsonObject>("GET", `/benchmark/curves?${query({ min_grade: minGrade, ...(budget ? { budget } : {}) })}`);

export const fetchBenchmarkGraph = (
  name: string,
  maxDepth: number = DEFAULT_GRAPH_DEPTH,
  limit: number = DEFAULT_GRAPH_NODE_LIMIT,
) => request<JsonObject>("GET", `/benchmark/graph?${query({ name, max_depth: maxDepth, limit })}`);

export const fetchBenchmarkPage = (graph: string, page: string) =>
  request<JsonObject>("GET", `/benchmark/page?${query({ graph, name: page })}`);

export const fetchAudit = (annotator: string = DEFAULT_ANNOTATOR) =>
  request<JsonObject>("GET", `/benchmark/audit?${query({ annotator })}`);

export const putAuditLabel = (id: string, humanLabel: number | null, annotator: string = DEFAULT_ANNOTATOR) =>
  request<JsonObject>("PUT", `/benchmark/audit/${encodeURIComponent(id)}?${query({ annotator })}`, {
    body: { human_label: humanLabel },
  });

export const fetchAuditScore = (annotator: string = DEFAULT_ANNOTATOR, source = "ui") =>
  request<JsonObject>("POST", `/benchmark/audit/score?${query({ annotator, source })}`);

export const fetchBenchmarkEstimate = (budget: number) =>
  request<JsonObject>("GET", `/benchmark/estimate?${query({ budget })}`);

export const startBenchmarkJob = (kind: string, args: JsonObject) =>
  request<JsonObject>("POST", "/benchmark/jobs", { body: { kind, args } });

export const fetchBenchmarkJob = () => request<JsonObject>("GET", "/benchmark/jobs/current");

export const stopBenchmarkJob = () => request<JsonObject>("POST", "/benchmark/jobs/stop");
