/** The crawl session's calls to the API: whether a crawl runs, its LLM calls, its parts and its live feed. */
import { request } from "../../shared/api";
import type { StatusBoard } from "./model/subsystems";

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
  /** What waits for each stage, by its name in the Pipelines settings; null when no crawl runs. */
  queues?: Record<string, { size: number; max: number | null }> | null;
}

export const fetchCrawlStatus = (signal?: AbortSignal) => request<CrawlStatus>("GET", "/status", { signal });

/** What each part of the crawl is doing now; null before the first crawl. */
export const fetchStatusBoard = (signal?: AbortSignal) =>
  request<{ board: StatusBoard | null }>("GET", "/api/v2/status", { signal }).then((reply) => reply.board);

/**
 * Where to follow a crawl: the running crawl's own address, or the one the saved settings give the
 * next crawl. A run can use another port than the saved one, so the crawl's address comes first.
 */
export const fetchStreamUrl = async (): Promise<string> => {
  const { stream_url: running } = await request<{ stream_url: string | null }>("GET", "/api/v2/status");
  if (running) return running;
  return (await request<{ crawl_stream_url: string }>("GET", "/api/v2/ui-config")).crawl_stream_url;
};
