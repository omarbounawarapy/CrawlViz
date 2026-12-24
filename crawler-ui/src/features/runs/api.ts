/** The recorded runs in the API: `/api/v2/runs`. */
import { request, requestText } from "../../shared/api";

/** Why a run cannot be opened. */
export type RunProblem = "no_recording" | "newer_format" | "unreadable";

/** One recorded run. A figure is null when the recording does not hold it. */
export interface RunSummary {
  run_id: string;
  blueprint_name: string | null;
  topic: string | null;
  /** Unix seconds. */
  started_at: number;
  mode: string | null;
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

/** A wire message as the crawl sent it (docs/crawl_messages.ts). */
export type RecordedEvent = Record<string, unknown> & { type: string };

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

/** Start a crawl with the run's own blueprint, settings and random seed. */
export const rerunCrawl = (runId: string) => request<{ crawl_id: string }>("POST", `${runPath(runId)}/rerun`);
