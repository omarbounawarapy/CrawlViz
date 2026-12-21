/**
 * The run feature's calls to the API. Reads take the signal `useApiResource` hands them, so a
 * load is cancelled when the page leaves the screen.
 */
import { request } from "../../shared/api";

export { fetchTemplate, fetchTemplates, type TemplateList, type TemplateReply } from "../blueprints";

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

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });

export const startCrawl = (templateName: string, overrides: Record<string, unknown>) =>
  request<unknown>("POST", "/run", {
    body: { templateName, ...(Object.keys(overrides).length ? { overrides } : {}) },
  });

export const stopCrawl = () => request<StopReply>("POST", "/stop");
