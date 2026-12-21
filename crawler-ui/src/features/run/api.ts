/**
 * The run feature's calls to the API. Reads take the signal `useApiResource` hands them, so a
 * load is cancelled when the page leaves the screen.
 */
import { request } from "../../shared/api";

export interface TemplateList {
  templates: string[];
}

export interface LlmCallCount {
  used: number;
  limit: number | null;
  refused: number;
}

export interface CrawlStatus {
  running: boolean;
  llm_calls?: LlmCallCount | null;
}

export interface StopReply {
  stopped: boolean;
}

/** A stored blueprint: the backend sends it wrapped in `content` or bare. */
export type TemplateReply = { content?: Record<string, unknown> } & Record<string, unknown>;

export const fetchTemplates = (signal?: AbortSignal) => request<TemplateList>("GET", "/templates", { signal });

export const fetchTemplate = (name: string, signal?: AbortSignal) =>
  request<TemplateReply>("GET", `/templates/${encodeURIComponent(name)}`, { signal });

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });

export const startCrawl = (templateName: string, overrides: Record<string, unknown>) =>
  request<unknown>("POST", "/run", {
    body: { templateName, ...(Object.keys(overrides).length ? { overrides } : {}) },
  });

export const stopCrawl = () => request<StopReply>("POST", "/stop");
