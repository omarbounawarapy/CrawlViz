/** How each event changes the crawl on screen. Nothing here is derived: see metrics.ts for that. */
import type {
  CandidateEvaluatedMsg,
  CrawlStoppedMsg,
  NodeAddedMsg,
  NodeErrorMsg,
  NodeScoredDetailMsg,
  NodeStateChangedMsg,
  PipelineEventMsg,
  PipelineStat,
  SnapshotFullMsg,
  SubsystemStatusMsg,
} from "../../../../../docs/crawl_messages";
import { CrawlDraft } from "./crawlDraft";
import type { AppNote, CrawlEvent } from "./crawlEvents";
import { MAX_CANDIDATES, MAX_ERRORS, type CrawlPage, type CrawlState, type StageStat } from "./crawlState";
import { withBoard } from "./subsystems";

/** A message whose fields may be missing: old recordings and the sample leave some out. */
type Loose<Message extends { type: string }> = Pick<Message, "type"> & Partial<Omit<Message, "type">>;

type EventOf<Type extends CrawlEvent["type"]> = Extract<CrawlEvent, { type: Type }>;

// The backend's end states for a crawl that ran to its end. Any other answer means it was cut
// off: "failed", or "idle" from a backend that restarted and no longer knows the crawl.
const COMPLETED_STATES: ReadonlySet<string | null> = new Set(["finished", "stopped"]);

const EMPTY_STAGE: StageStat = {
  started: 0,
  completed: 0,
  failed: 0,
  queue_size: 0,
  last_duration_ms: null,
  avg_duration_ms: null,
  _totalDuration: 0,
  _samples: 0,
};

const edgeBetween = (parentId: string, childId: string) => `${parentId}→${childId}`;

/** Appends to a list that keeps only its newest `limit` entries. */
function appendBounded<Entry>(list: Entry[], entries: readonly Entry[], limit: number): void {
  for (const entry of entries) list.push(entry);
  if (list.length > limit) list.splice(0, list.length - limit);
}

/** The sum behind a snapshot's average, so live events blend into it. No timing means no samples. */
function stageFromSnapshot(stat: PipelineStat): StageStat {
  const average = stat.avg_duration_ms ?? null;
  const samples = average === null ? 0 : stat.completed;
  return { ...stat, queue_size: stat.queue_size ?? 0, _totalDuration: (average ?? 0) * samples, _samples: samples };
}

function showSnapshot(draft: CrawlDraft, message: Loose<SnapshotFullMsg>): void {
  const nodes = new Map<string, CrawlPage>();
  // Whoever joins mid-crawl never saw the NODE_ADDED events, so the edges come from the parents.
  const edges = new Set<string>();
  for (const node of message.nodes ?? []) {
    nodes.set(node.node_id, node);
    if (node.parent_id) edges.add(edgeBetween(node.parent_id, node.node_id));
  }
  const stages = Object.entries(message.pipeline_stats ?? {});
  draft.replace({
    nodes,
    edges,
    status: message.status ?? "RUNNING",
    stop_reason: message.stop_reason ?? null,
    stop_detail: null,
    duration_seconds: null,
    stopped_by_user: false,
    metrics: message.metrics ?? draft.state.metrics,
    pipelineStats: Object.fromEntries(stages.map(([stage, stat]) => [stage, stageFromSnapshot(stat)])),
    candidates: (message.candidates ?? []).slice(-MAX_CANDIDATES),
    nodeDetails: message.node_details ?? {},
    errors: (message.errors ?? []).slice(-MAX_ERRORS),
  });
}

function addPage(draft: CrawlDraft, { node }: Loose<NodeAddedMsg>): void {
  if (!node?.node_id) return;
  draft.nodes().set(node.node_id, node);
  if (node.parent_id) draft.edges().add(edgeBetween(node.parent_id, node.node_id));
}

function movePageOn(draft: CrawlDraft, message: NodeStateChangedMsg): void {
  const page = draft.state.nodes.get(message.node_id);
  if (!page) return;
  draft.nodes().set(message.node_id, {
    ...page,
    state: message.state,
    links_accepted: message.links_accepted ?? page.links_accepted,
    links_rejected: message.links_rejected ?? page.links_rejected,
    items_accepted: message.items_accepted ?? page.items_accepted,
    scored_count: message.scored_count ?? page.scored_count,
  });
}

function expandPage(draft: CrawlDraft, pageId: string): void {
  const page = draft.state.nodes.get(pageId);
  if (page) draft.nodes().set(pageId, { ...page, state: "EXPANDED" });
}

function stopCrawl(draft: CrawlDraft, message: Loose<CrawlStoppedMsg>): void {
  draft.set({
    status: "STOPPED",
    stop_reason: message.reason ?? null,
    stop_detail: message.detail ?? null,
    duration_seconds: message.duration ?? null,
    metrics: message.metrics ?? draft.state.metrics,
  });
}

function withDuration(stat: StageStat, duration: number | null | undefined): StageStat {
  const completed = stat.completed + 1;
  if (duration == null) return { ...stat, completed };
  const total = stat._totalDuration + duration;
  const samples = stat._samples + 1;
  return {
    ...stat,
    completed,
    last_duration_ms: duration,
    avg_duration_ms: total / samples,
    _totalDuration: total,
    _samples: samples,
  };
}

function stageAfter(stat: StageStat, { phase, queue_size: depth, duration_ms }: Loose<PipelineEventMsg>): StageStat {
  switch (phase) {
    case "enqueued":
      return { ...stat, queue_size: depth ?? stat.queue_size };
    case "started":
      // An item leaving the queue. The backend sends the depth only when it enqueues, so without
      // this the queue length would never fall.
      return { ...stat, started: stat.started + 1, queue_size: depth ?? Math.max(0, stat.queue_size - 1) };
    case "completed":
      return withDuration(stat, duration_ms);
    case "failed":
      return { ...stat, failed: stat.failed + 1 };
    default:
      return stat;
  }
}

function tickStage(draft: CrawlDraft, message: Loose<PipelineEventMsg>): void {
  if (!message.stage) return;
  const stats = draft.pipelineStats();
  stats[message.stage] = stageAfter(stats[message.stage] ?? EMPTY_STAGE, message);
}

function addCandidates(draft: CrawlDraft, message: CandidateEvaluatedMsg): void {
  const { parent_id, decision, ts, candidates } = message;
  const added = candidates.map((candidate) => ({ ...candidate, parent_id, decision, ts }));
  appendBounded(draft.candidates(), added, MAX_CANDIDATES);
}

function addDetail(draft: CrawlDraft, message: NodeScoredDetailMsg): void {
  const { node_id, nlp_score, nlp_breakdown, llm_score, priority, priority_strategy } = message;
  draft.nodeDetails()[node_id] = { node_id, nlp_score, nlp_breakdown, llm_score, priority, priority_strategy };
}

function addError(draft: CrawlDraft, { node_id, stage, error_type, error_message, ts }: NodeErrorMsg): void {
  appendBounded(draft.errors(), [{ node_id, stage, error_type, error_message, ts }], MAX_ERRORS);
}

function updatePart(draft: CrawlDraft, { entry }: Loose<SubsystemStatusMsg>): void {
  if (entry) draft.set({ subsystems: { ...draft.state.subsystems, [entry.subsystem]: entry } });
}

/** Ignored once the feed is open again or the stop is known, so a late answer cannot end the next crawl. */
function endCrawl(draft: CrawlDraft, { crawl_state: crawlState }: Extract<AppNote, { type: "__CRAWL_ENDED" }>): void {
  const { status, connectionStatus, stopped_by_user: stoppedByUser } = draft.state;
  if (status !== "RUNNING" || connectionStatus !== "DISCONNECTED") return;
  draft.set({
    status: COMPLETED_STATES.has(crawlState) ? "STOPPED" : "FAILED",
    stopped_by_user: stoppedByUser || crawlState === "stopped",
  });
}

const HANDLERS: { [Type in CrawlEvent["type"]]: (draft: CrawlDraft, event: EventOf<Type>) => void } = {
  SNAPSHOT_FULL: showSnapshot,
  NODE_ADDED: addPage,
  NODE_STATE_CHANGED: movePageOn,
  NODE_EXPANDED: (draft, { parent_id }) => {
    expandPage(draft, parent_id);
  },
  CRAWL_STOPPED: stopCrawl,
  PIPELINE_EVENT: tickStage,
  CANDIDATE_EVALUATED: addCandidates,
  NODE_SCORED_DETAIL: addDetail,
  NODE_ERROR: addError,
  SUBSYSTEM_STATUS: updatePart,
  // The log shows it; no page reads it from the state.
  SETTINGS_CHANGED: () => undefined,
  // A feed that opens belongs to the crawl running now, so what is known of the last one goes.
  __WS_CONNECTED: (draft) => {
    draft.set({ connectionStatus: "CONNECTED", subsystems: {} });
  },
  __WS_DISCONNECTED: (draft) => {
    draft.set({ connectionStatus: "DISCONNECTED" });
  },
  __USER_STOPPED: (draft) => {
    draft.set({ stopped_by_user: true });
  },
  __CRAWL_ENDED: endCrawl,
  __STATUS_BOARD: (draft, { board }) => {
    draft.set({ subsystems: withBoard(draft.state.subsystems, board) });
  },
};

/** Applies one event to the draft. A type this build does not know changes nothing. */
export function applyTo(draft: CrawlDraft, event: CrawlEvent): void {
  if (!Object.hasOwn(HANDLERS, event.type)) return;
  // The table pairs each type with a handler for that type, which TypeScript cannot follow here.
  const handle = HANDLERS[event.type] as (draft: CrawlDraft, event: CrawlEvent) => void;
  handle(draft, event);
}

/** The state after one event, leaving the one it was given as it was. */
export function applyEvent(state: CrawlState, event: CrawlEvent): CrawlState {
  const draft = new CrawlDraft(state);
  applyTo(draft, event);
  return draft.finish();
}
