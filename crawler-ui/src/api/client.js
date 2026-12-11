// The REST calls of the v1 routes, over the shared HTTP client (shared/api). Features move
// their calls into their own api.ts as they are converted (ADR 10).
import { request } from "../shared/api";

export { API_STATUS_EVENT, isAbortError } from "../shared/api";

// `signal` is optional: pass an AbortController's signal to cancel a request a newer one replaces.
const req = (method, path, body, signal) => request(method, path, { body, signal });

export const fetchTemplates = () => req("GET", "/templates");
export const fetchTemplate = (name) => req("GET", `/templates/${name}`);
export const createTemplate = (name, content) =>
  req("POST", `/templates?name=${encodeURIComponent(name)}`, { content });
export const updateTemplate = (name, content) => req("PUT", `/templates/${name}`, { content });
export const deleteTemplate = (name) => req("DELETE", `/templates/${name}`);
export const runCrawl = (templateName, overrides, seed) =>
  req("POST", "/run", {
    templateName,
    ...(overrides && Object.keys(overrides).length ? { overrides } : {}),
    ...(seed != null ? { seed } : {}),
  });
export const stopCrawl = () => req("POST", "/stop");
export const crawlStatus = () => req("GET", "/status");

// ── Validation Layer ────────────────────────────────────────────────────────
export const fetchValidationTables = (signal) => req("GET", "/validation/tables", undefined, signal);
export const fetchValidationCrawls = (table, signal) =>
  req("GET", `/validation/${encodeURIComponent(table)}/crawls`, undefined, signal);
export const fetchValidationSample = (table, crawlId, limit = 20, offset = 0, signal) => {
  const params = new URLSearchParams({ limit, offset });
  if (crawlId) params.set("crawl_id", crawlId);
  return req("GET", `/validation/${encodeURIComponent(table)}/sample?${params}`, undefined, signal);
};

// ── Configuration (V2) ──────────────────────────────────────────────────────
// Schema-driven; see config/runtime_config.py. Saves apply from the next crawl.
export const fetchConfigSchema = () => req("GET", "/config/schema");
export const fetchConfig = () => req("GET", "/config");
export const fetchConfigDefaults = () => req("GET", "/config/defaults");
export const saveConfig = (values) => req("PUT", "/config", { values });
export const replaceConfig = (values) => req("PUT", "/config/replace", { values });
export const validateConfig = (values) => req("POST", "/config/validate", { values });
export const exportConfig = () => req("GET", "/config/export");
export const fetchPresets = () => req("GET", "/config/presets");
export const savePreset = (name, values) =>
  req("PUT", `/config/presets/${encodeURIComponent(name)}`, values ? { values } : undefined);
export const deletePreset = (name) => req("DELETE", `/config/presets/${encodeURIComponent(name)}`);
export const applyPreset = (name) => req("POST", `/config/presets/${encodeURIComponent(name)}/apply`);
export const patchLiveConfig = (values) => req("PATCH", "/config/live", { values });
export const resetConfig = (section) =>
  req("POST", `/config/reset${section ? `?section=${encodeURIComponent(section)}` : ""}`);
export const fetchProviders = () => req("GET", "/config/providers");
export const fetchKeys = () => req("GET", "/keys");
export const addKey = (provider, key) => req("POST", "/keys", { provider, key });
export const removeKey = (provider, id) =>
  req("DELETE", `/keys/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`);

// ── Benchmark ───────────────────────────────────────────────────────────────
export const fetchBenchmarkOverview = () => req("GET", "/benchmark/overview");
export const fetchBenchmarkRuns = () => req("GET", "/benchmark/runs");
export const fetchBenchmarkRun = (name) => req("GET", `/benchmark/runs/${encodeURIComponent(name)}`);
export const fetchBenchmarkCurves = (minGrade = 1, budget) => {
  const p = new URLSearchParams({ min_grade: minGrade });
  if (budget) p.set("budget", budget);
  return req("GET", `/benchmark/curves?${p}`);
};
export const fetchBenchmarkGraph = (name, maxDepth = 1, limit = 300) =>
  req("GET", `/benchmark/graph?name=${encodeURIComponent(name)}&max_depth=${maxDepth}&limit=${limit}`);
export const fetchBenchmarkPage = (graph, page) =>
  req("GET", `/benchmark/page?graph=${encodeURIComponent(graph)}&name=${encodeURIComponent(page)}`);
export const fetchAudit = (annotator = "1") => req("GET", `/benchmark/audit?annotator=${annotator}`);
export const putAuditLabel = (id, humanLabel, annotator = "1") =>
  req("PUT", `/benchmark/audit/${encodeURIComponent(id)}?annotator=${annotator}`, { human_label: humanLabel });
export const fetchAuditScore = (annotator = "1", source = "ui") =>
  req("POST", `/benchmark/audit/score?annotator=${annotator}&source=${source}`);
export const fetchBenchmarkEstimate = (budget) => req("GET", `/benchmark/estimate?budget=${budget}`);
export const startBenchmarkJob = (kind, args) => req("POST", "/benchmark/jobs", { kind, args });
export const benchmarkJob = () => req("GET", "/benchmark/jobs/current");
export const stopBenchmarkJob = () => req("POST", "/benchmark/jobs/stop");
export const previewPrompt = (body) => req("POST", "/config/prompts/preview", body);
