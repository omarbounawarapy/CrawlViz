/** Shared helpers with no UI: the only import path into `shared/lib`. */
export {
  MISSING,
  currentLocale,
  formatClock,
  formatCost,
  formatCount,
  formatDateTime,
  formatDecimal,
  formatDuration,
  formatPercent,
  formatRelativeTime,
  formatScore,
  SCORE_SCALES,
  formatTimestamp,
  formatTokens,
  plural,
  type ScoreKind,
  type ScoreScales,
} from "./format";
export { describeStageFailure, type StageFailure, type StageFailureText } from "./stageErrors";
export { svgNumber } from "./svgPath";
