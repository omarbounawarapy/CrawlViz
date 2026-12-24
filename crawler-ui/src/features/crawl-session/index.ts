/**
 * The crawl session's public surface (ARCH-2): the one store of the crawl being watched,
 * fed by the stream hook, and the words and stage lists the pages show it with.
 */
export { fetchCrawlStatus, fetchStreamUrl, type CrawlStatus, type LlmCallCount } from "./api";
export { useBatchedDispatch } from "./hooks/useBatchedDispatch";
export { useCrawlEndCheck } from "./hooks/useCrawlEndCheck";
export { useCrawlStream } from "./hooks/useCrawlStream";
export { useStatusBoard } from "./hooks/useStatusBoard";
export { TYPE_BADGE } from "./model/constants";
export { crawlStatusWords } from "./model/crawlStatus";
export { INITIAL_STATE } from "./model/initialState";
export { deriveMetrics } from "./model/metrics";
export { PIPELINE_STAGE_LABELS, PIPELINE_STAGES } from "./model/nodeStates";
export { crawlReducer } from "./model/reducer";
export type { LlmFacts, SubsystemEntry, SubsystemName, Subsystems, SubsystemState } from "./model/subsystems";
