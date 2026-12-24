/** The crawl on screen, as every page reads it. */
import type {
  CandidateRecord,
  CrawlMetrics,
  ErrorRecord,
  NodeDetailRecord,
  NodeRecord,
  NodeStateChangedMsg,
  PipelineStat,
} from "../../../../../docs/crawl_messages";
import type { LoggedEvent } from "./crawlEvents";
import type { Subsystems } from "./subsystems";

/** A page, with the counts its later stages report. */
export type CrawlPage = NodeRecord &
  Partial<Pick<NodeStateChangedMsg, "links_accepted" | "links_rejected" | "items_accepted" | "scored_count">>;

/** A stage's figures, with the sum and count its running average is made of. */
export interface StageStat extends PipelineStat {
  queue_size: number;
  _totalDuration: number;
  _samples: number;
}

/** The state just after the event at `index`, so that a seek need not start from the first event. */
export interface Checkpoint {
  index: number;
  state: CrawlState;
}

export type CrawlLifecycle = "IDLE" | "RUNNING" | "STOPPED" | "FAILED";

export interface CrawlState {
  nodes: ReadonlyMap<string, CrawlPage>;
  /** "parent→child" */
  edges: ReadonlySet<string>;
  metrics: CrawlMetrics | null;
  status: CrawlLifecycle;
  stop_reason: string | null;
  /** The sentence behind `stop_reason`, such as which limit was reached. */
  stop_detail: string | null;
  duration_seconds: number | null;
  /** The user's stop request was accepted. */
  stopped_by_user: boolean;
  eventLog: readonly LoggedEvent[];
  /** The event the replay stands at; null while the newest is shown. */
  _replayIndex: number | null;
  _checkpoints: readonly Checkpoint[];
  /** The live feed's health, apart from `status`: a dropped connection does not end a crawl. */
  connectionStatus: "CONNECTING" | "CONNECTED" | "DISCONNECTED";
  pipelineStats: Readonly<Partial<Record<string, StageStat>>>;
  /** Newest last, at most MAX_CANDIDATES. */
  candidates: readonly CandidateRecord[];
  nodeDetails: Readonly<Partial<Record<string, NodeDetailRecord>>>;
  /** Newest last, at most MAX_ERRORS. */
  errors: readonly ErrorRecord[];
  subsystems: Subsystems;
}

// The backend's own limits (_MAX_CANDIDATES and _MAX_ERRORS in telemetry/crawl_state_snapshot.py),
// so a long crawl cannot grow these lists without end.
export const MAX_CANDIDATES = 4000;
export const MAX_ERRORS = 1000;

export const INITIAL_STATE: CrawlState = {
  nodes: new Map(),
  edges: new Set(),
  metrics: null,
  status: "IDLE",
  stop_reason: null,
  stop_detail: null,
  duration_seconds: null,
  stopped_by_user: false,
  eventLog: [],
  _replayIndex: null,
  _checkpoints: [],
  connectionStatus: "CONNECTING",
  pipelineStats: {},
  candidates: [],
  nodeDetails: {},
  errors: [],
  subsystems: {},
};
