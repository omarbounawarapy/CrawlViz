/**
 * The run feature's calls to the API. Reads take the signal `useApiResource` hands them, so a
 * load is cancelled when the page leaves the screen.
 */
import { request } from "../../shared/api";

export { fetchTemplate, fetchTemplates, type TemplateList, type TemplateReply } from "../blueprints";
export { fetchCrawlStatus, type CrawlStatus, type LlmCallCount } from "../crawl-session";

export interface StopReply {
  stopped: boolean;
}

export const startCrawl = (templateName: string, overrides: Record<string, unknown>) =>
  request<unknown>("POST", "/run", {
    body: { templateName, ...(Object.keys(overrides).length ? { overrides } : {}) },
  });

export const stopCrawl = () => request<StopReply>("POST", "/stop");
