import { stopReasonWords } from "../../../utils/formatters";
import type { CrawlLifecycle, CrawlState } from "./crawlState";

const STATUS_WORDS: Readonly<Record<CrawlLifecycle, string>> = {
  IDLE: "Idle",
  RUNNING: "Crawling",
  STOPPED: "Finished",
  FAILED: "Failed",
};

const STOPPED_BY_USER_WORDS = "Stopped by you";

/**
 * The words for a crawl's lifecycle, in one place so no two pages describe a state differently.
 * `reason` is why a finished crawl ended, or null when there is nothing to add.
 */
export function crawlStatusWords({
  status,
  stop_reason: stopReason,
  stopped_by_user: stoppedByUser,
}: Pick<CrawlState, "status"> & Partial<Pick<CrawlState, "stop_reason" | "stopped_by_user">>): {
  word: string;
  reason: string | null;
} {
  if (status !== "STOPPED") return { word: STATUS_WORDS[status], reason: null };
  if (stoppedByUser) return { word: STOPPED_BY_USER_WORDS, reason: null };
  return { word: STATUS_WORDS.STOPPED, reason: stopReason ? stopReasonWords(stopReason) : null };
}
