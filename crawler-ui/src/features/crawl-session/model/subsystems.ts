/**
 * What each part of a running crawl is doing, as the backend reports it: the payload of
 * SUBSYSTEM_STATUS (docs/crawl_messages.ts) and of the board in GET /api/v2/status.
 */
export type SubsystemName = "embedder" | "space" | "llm" | "fetch" | "robots" | "export";
export type SubsystemState = "off" | "starting" | "ready" | "waiting" | "failed";

export interface LlmFacts {
  provider: string | null;
  model: string | null;
  calls: number;
  budget_calls: number | null;
  /** Missing, like the cost below, in a recording made before these limits. */
  budget_tokens?: number | null;
  budget_cost_usd?: number | null;
  calls_refused: number;
  cache_hits: number;
  failed_calls: number;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number | null;
  /** Calls by how they ended; an old recording may not have it. */
  outcomes?: Partial<Record<string, number>>;
  /** Calls whose record could not be written to the run's folder; missing in an old recording. */
  unsaved_records?: number;
}

export interface SubsystemEntry {
  subsystem: SubsystemName;
  state: SubsystemState;
  reason: string | null;
  /** Unix seconds. */
  since: number;
  /** Unix seconds; only while waiting, and only when the backend knows it. */
  retry_at: number | null;
  /** Counts and names that differ per subsystem; `LlmFacts` for "llm". */
  facts: object;
}

export type Subsystems = Partial<Record<SubsystemName, SubsystemEntry>>;

/** What the crawl has asked of its LLM; null before the LLM is in use. */
export function llmFactsOf({ llm }: Subsystems): LlmFacts | null {
  return llm && llm.state !== "off" ? (llm.facts as LlmFacts) : null;
}

export interface StatusBoard {
  subsystems: Record<SubsystemName, SubsystemEntry>;
}

/** The known entries plus those of `board` that no live message has brought yet. */
export function withBoard(known: Subsystems, board: StatusBoard): Subsystems {
  return { ...board.subsystems, ...known };
}
