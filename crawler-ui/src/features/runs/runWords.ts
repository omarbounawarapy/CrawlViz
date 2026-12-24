import { MISSING, formatDateTime, formatDuration, formatTokens } from "../../shared/lib";
import { stopReasonWords } from "../../utils/formatters";
import type { RunSummary } from "./api";
import { runsMessages as copy } from "./messages";

const MS_PER_SECOND = 1000;

export const startWords = (run: RunSummary) => formatDateTime(run.started_at * MS_PER_SECOND);

export const modeWords = (run: RunSummary) =>
  run.mode === null ? copy.modeUnknown : (copy.modes[run.mode] ?? run.mode);

export function endWords(run: RunSummary): string {
  if (run.problem) return copy.problems[run.problem];
  if (run.recording) return copy.recording;
  return run.end_reason === null ? copy.cutOff : (stopReasonWords(run.end_reason) as string);
}

export const durationWords = (run: RunSummary) =>
  run.duration_seconds === null ? MISSING : formatDuration(run.duration_seconds * MS_PER_SECOND);

export const tokenWords = (run: RunSummary) =>
  run.llm_calls === null ? MISSING : formatTokens((run.input_tokens ?? 0) + (run.output_tokens ?? 0));
