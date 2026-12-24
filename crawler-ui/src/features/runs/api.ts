/** The recorded runs in the API: `/api/v2/runs`. */
import { request, requestText } from "../../shared/api";
import type { CrawlEvent } from "../crawl-session";
import type { RunMode } from "../run-mode";

/** Why a run cannot be opened. */
export type RunProblem = "no_recording" | "newer_format" | "unreadable";

/** One recorded run. A figure is null when the recording does not hold it. */
export interface RunSummary {
  run_id: string;
  blueprint_name: string | null;
  topic: string | null;
  /** Unix seconds. */
  started_at: number;
  mode: RunMode | null;
  model: string | null;
  /** The run this one repeats. */
  rerun_of: string | null;
  pages_found: number | null;
  pages_fetched: number | null;
  pages_expanded: number | null;
  llm_calls: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  duration_seconds: number | null;
  end_reason: string | null;
  recording: boolean;
  size_bytes: number;
  problem: RunProblem | null;
}

export interface RunPage {
  total: number;
  runs: RunSummary[];
}

/** A message as the crawl sent it. */
export type RecordedEvent = CrawlEvent;

const runPath = (runId: string) => `/api/v2/runs/${encodeURIComponent(runId)}`;

export const fetchRuns = (limit: number, offset: number, signal?: AbortSignal) =>
  request<RunPage>("GET", `/api/v2/runs?limit=${String(limit)}&offset=${String(offset)}`, { signal });

/** Every message of the run. A last line cut short, by a crawl that was killed, is left out. */
export async function fetchRunEvents(runId: string, signal?: AbortSignal): Promise<RecordedEvent[]> {
  const text = await requestText("GET", `${runPath(runId)}/events`, { signal });
  return text.split("\n").flatMap((line) => {
    if (!line) return [];
    try {
      return [JSON.parse(line) as RecordedEvent];
    } catch {
      return [];
    }
  });
}

export const deleteRun = (runId: string) =>
  request<{ run_id: string; restorable_until: number }>("DELETE", runPath(runId));

export const restoreRun = (runId: string) => request<RunSummary>("POST", `${runPath(runId)}/restore`);

/** What a run was started with; `overrides` are its settings as changes to the saved ones. */
export interface RunInputs {
  run_id: string;
  blueprint: Record<string, unknown>;
  overrides: Record<string, unknown>;
  seed: number | null;
  /** Prompts with a recorded answer that a new crawl can reuse. */
  recorded_answers: number;
}

/** Where a repeated run gets its LLM scores: from the model, from its recording, or from both. */
export type LlmAnswers = "ask_model" | "recorded" | "recorded_then_model";

export const fetchRunInputs = (runId: string, signal?: AbortSignal) =>
  request<RunInputs>("GET", `${runPath(runId)}/inputs`, { signal });

/**
 * Start a crawl with the run's own blueprint, settings and random seed. With `overrides` it has
 * the saved settings and these instead of the recorded settings.
 */
export const rerunCrawl = (runId: string, overrides?: Record<string, unknown>, llmAnswers: LlmAnswers = "ask_model") =>
  request<{ crawl_id: string }>("POST", `${runPath(runId)}/rerun`, {
    body: { ...(overrides ? { overrides } : {}), llm_answers: llmAnswers },
  });

/** One value two runs were started with that is not the same; null when a run did not have it. */
export interface InputDifference {
  area: "run" | "blueprint" | "settings";
  path: string;
  first: unknown;
  second: unknown;
}

/** A page that one of the runs fetched and the other did not. */
export interface ReachedPage {
  url: string;
  depth: number;
  priority: number | null;
  llm_score: number | null;
}

export interface RunComparison {
  first: RunSummary;
  second: RunSummary;
  /** False when a run recorded nothing about how it was started. */
  inputs_known: boolean;
  differences: InputDifference[];
  /** How many different prompts each run sent, and how many both did; null when none did. */
  prompts: { first: number; second: number; both: number } | null;
  fetched_by_both: number;
  only_first: ReachedPage[];
  only_second: ReachedPage[];
}

export const fetchComparison = (firstId: string, secondId: string, signal?: AbortSignal) =>
  request<RunComparison>("GET", `${runPath(firstId)}/compare/${encodeURIComponent(secondId)}`, { signal });
