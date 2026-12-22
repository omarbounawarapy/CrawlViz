/** The crawl session's call to the API: whether a crawl is running, and its LLM call count. */
import { request } from "../../shared/api";

export interface LlmCallCount {
  used: number;
  limit: number | null;
  refused: number;
}

/** Why the last crawl failed, in words made for the reader. */
export interface CrawlFailure {
  error_type: string;
  message: string;
}

export interface CrawlStatus {
  running: boolean;
  llm_calls?: LlmCallCount | null;
  last_error?: CrawlFailure | null;
}

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });
