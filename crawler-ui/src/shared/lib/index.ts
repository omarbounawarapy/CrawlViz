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
  formatEventTime,
  formatPercent,
  formatRelativeTime,
  formatRounded,
  formatScore,
  SCORE_SCALES,
  formatTokens,
  plural,
  type ScoreKind,
  type ScoreScales,
} from "./format";
export { describeStageFailure, type StageFailure, type StageFailureText } from "./stageErrors";
export { svgNumber } from "./svgPath";
export { decoded, pageName } from "./pageName";
export { createKeptEdits, dropKeptEdits, type KeptEdits } from "./keptEdits";
export { matchesMedia } from "./matchesMedia";
