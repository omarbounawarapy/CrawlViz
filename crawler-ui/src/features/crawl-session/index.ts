/**
 * The crawl session's public surface (ARCH-2): the one store of the crawl being watched,
 * fed by the stream hook, and the words and stage lists the pages show it with.
 */
export { fetchCrawlStatus, fetchStreamUrl, type CrawlStatus, type LlmCallCount } from "./api";
export { useBatchedDispatch } from "./hooks/useBatchedDispatch";
export { useCrawlEndCheck } from "./hooks/useCrawlEndCheck";
export { useCrawlStream } from "./hooks/useCrawlStream";
export { useStatusBoard } from "./hooks/useStatusBoard";
export { TYPE_BADGE } from "./model/eventBadges";
export { crawlStatusWords } from "./model/crawlStatus";
export type { CrawlAction, CrawlDispatch, CrawlEvent, EventDispatch, LoggedEvent } from "./model/crawlEvents";
export {
  INITIAL_STATE,
  type CrawlLifecycle,
  type CrawlPage,
  type CrawlState,
  type StageStat,
} from "./model/crawlState";
export { deriveMetrics, type CrawlFigures } from "./model/metrics";
export { NODE_STATE_ORDER, PIPELINE_STAGE_LABELS, PIPELINE_STAGES } from "./model/nodeStates";
export { crawlReducer } from "./model/reducer";
export { llmFactsOf } from "./model/subsystems";
export type { LlmFacts, SubsystemEntry, SubsystemName, Subsystems, SubsystemState } from "./model/subsystems";
