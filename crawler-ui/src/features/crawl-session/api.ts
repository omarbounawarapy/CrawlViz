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

/** Where the crawl is in its life; "idle" when the backend has run none since it started. */
export type CrawlLifecycleState = "idle" | "starting" | "running" | "stopping" | "stopped" | "finished" | "failed";

export interface CrawlStatus {
  running: boolean;
  crawl_state?: CrawlLifecycleState | null;
  llm_calls?: LlmCallCount | null;
  last_error?: CrawlFailure | null;
}

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });
