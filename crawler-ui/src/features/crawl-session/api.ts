/** The crawl session's call to the API: whether a crawl is running, and its LLM call count. */
import { request } from "../../shared/api";

export interface LlmCallCount {
  used: number;
  limit: number | null;
  refused: number;
}

export interface CrawlStatus {
  running: boolean;
  llm_calls?: LlmCallCount | null;
}

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });
