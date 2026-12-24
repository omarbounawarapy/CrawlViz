/**
 * The run feature's calls to the API. Reads take the signal `useApiResource` hands them, so a
 * load is cancelled when the page leaves the screen.
 */
import { request } from "../../shared/api";
import type { LlmAnswers } from "../runs";

export { fetchTemplate, type TemplateReply } from "../blueprints";
export { fetchCrawlStatus, type CrawlStatus, type LlmCallCount } from "../crawl-session";

export interface BlueprintSummary {
  file: string;
  name: string;
  topic: string | null;
}

export interface CrawlLimit {
  name: "max_nodes" | "max_depth" | "max_duration";
  value: number;
  safe_value: number;
}

/** What to know before a crawl starts; `problems` are the reasons a start would be refused. */
export interface StartCheck {
  limits: CrawlLimit[];
  llm_call_limit: number | null;
  llm_token_limit: number | null;
  llm_cost_limit_usd: number | null;
  problems: string[];
}

export interface CrawlToCheck {
  blueprint_file?: string;
  run_id?: string;
  overrides: Record<string, unknown>;
  llm_answers?: LlmAnswers;
}

export const fetchBlueprints = (signal?: AbortSignal) =>
  request<{ blueprints: BlueprintSummary[] }>("GET", "/api/v2/blueprints", signal ? { signal } : {});

export const checkCrawlStart = (crawl: CrawlToCheck, signal?: AbortSignal) =>
  request<StartCheck>("POST", "/api/v2/crawls/preflight", signal ? { body: crawl, signal } : { body: crawl });

export interface StopReply {
  stopped: boolean;
}

export const startCrawl = (templateName: string, overrides: Record<string, unknown>) =>
  request<unknown>("POST", "/run", {
    body: { templateName, ...(Object.keys(overrides).length ? { overrides } : {}) },
  });

export const stopCrawl = () => request<StopReply>("POST", "/stop");
