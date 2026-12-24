import { withBoard } from "./subsystems";
import { INITIAL_STATE, MAX_CANDIDATES, MAX_ERRORS } from "./crawlState";

/** A checkpoint is kept after every so many events, so a seek replays at most a few hundred. */
export const SNAPSHOT_INTERVAL = 200;
/** Each checkpoint holds a copy of the page map; past this many, every other one is dropped. */
export const MAX_CHECKPOINTS = 120;

// The backend's end states for a crawl that ran to its end. Any other answer means it was cut
// off: "failed", or "idle" from a backend that restarted and no longer knows the crawl.
const COMPLETED_STATES = new Set(["finished", "stopped"]);

// ─────────────────────────────────────────────────────────────
// Pure event application (NO metrics, NO derived state)
//
// Every case here follows the same immutable-update discipline the V1
// reducer already used (new Map/Set/object on every change, never mutate
// in place) -- that discipline is *why* the checkpointing below can get
// away with storing plain references instead of deep-cloning: a past
// `state` value can never change out from under a stored checkpoint.
// ─────────────────────────────────────────────────────────────

export function applyEvent(state, event) {
  switch (event.type) {
    case "SNAPSHOT_FULL": {
      const nodes = new Map();
      // A client that joins mid-crawl never saw the NODE_ADDED events, so the edges come from the
      // parent of each node the snapshot lists.
      const edges = new Set();
      (event.nodes || []).forEach((n) => {
        nodes.set(n.node_id, { ...n });
        if (n.parent_id) edges.add(`${n.parent_id}→${n.node_id}`);
      });

      // V2: hydrate the telemetry slices too, so a client that connects
      // mid-crawl catches up on pipeline/candidate/error state and not
      // just the node graph.
      const pipelineStats = {};
      Object.entries(event.pipeline_stats || {}).forEach(([stage, s]) => {
        const completed = s.completed || 0;
        pipelineStats[stage] = {
          ...s,
          // Reconstructed running sum so subsequent live PIPELINE_EVENT
          // ticks blend into this average instead of discarding pre-join
          // history (the backend snapshot only carries the derived
          // average, not the raw sum/count it was built from).
          // A stage that reports completions with no timing (avg null) has no samples to blend.
          _totalDuration: (s.avg_duration_ms || 0) * completed,
          _samples: s.avg_duration_ms == null ? 0 : completed,
        };
      });

      const candidates = (event.candidates || []).slice(-MAX_CANDIDATES).map((c) => ({ ...c }));

      const nodeDetails = {};
      Object.entries(event.node_details || {}).forEach(([id, d]) => {
        nodeDetails[id] = { ...d };
      });

      const errors = (event.errors || []).slice(-MAX_ERRORS).map((e) => ({ ...e }));

      return {
        ...state,
        nodes,
        edges,
        status: event.status || "RUNNING",
        stop_reason: event.stop_reason || null,
        stop_detail: event.stop_detail ?? null,
        stopped_by_user: false,
        metrics: event.metrics || state.metrics,
        pipelineStats,
        candidates,
        nodeDetails,
        errors,
      };
    }

    case "NODE_ADDED": {
      if (!event.node?.node_id) return state;

      const nodes = state._owned ? state.nodes : new Map(state.nodes);
      const edges = state._owned ? state.edges : new Set(state.edges);

      const node = { ...event.node };
      const nodeId = node.node_id;
      const parentId = node.parent_id;

      nodes.set(nodeId, node);

      if (parentId) {
        edges.add(`${parentId}→${nodeId}`);
      }

      return { ...state, nodes, edges };
    }

    case "NODE_STATE_CHANGED": {
      if (!event.node_id) return state;

      const existing = state.nodes.get(event.node_id);
      if (!existing) return state;

      const nodes = state._owned ? state.nodes : new Map(state.nodes);

      nodes.set(event.node_id, {
        ...existing,
        state: event.state,
        links_accepted: event.links_accepted ?? existing.links_accepted,
        links_rejected: event.links_rejected ?? existing.links_rejected,
        items_accepted: event.items_accepted ?? existing.items_accepted,
        scored_count: event.scored_count ?? existing.scored_count,
      });

      return { ...state, nodes };
    }

    case "NODE_EXPANDED": {
      if (!event.parent_id) return state;

      const nodes = state._owned ? state.nodes : new Map(state.nodes);
      const parent = nodes.get(event.parent_id);

      if (parent) {
        nodes.set(event.parent_id, {
          ...parent,
          state: "EXPANDED",
        });
      }

      return { ...state, nodes };
    }

    case "CRAWL_STOPPED": {
      return {
        ...state,
        status: "STOPPED",
        stop_reason: event.reason ?? event.stop_reason ?? null,
        stop_detail: event.detail ?? null,
        duration_seconds: event.duration ?? null,
        metrics: event.metrics || state.metrics,
      };
    }

    // ─────────────────────────────────────────────────────────
    // V2 additions
    // ─────────────────────────────────────────────────────────

    case "PIPELINE_EVENT": {
      const stage = event.stage;
      if (!stage) return state;

      const prev = state.pipelineStats[stage] || {
        started: 0,
        completed: 0,
        failed: 0,
        queue_size: 0,
        last_duration_ms: null,
        avg_duration_ms: null,
        _totalDuration: 0,
        _samples: 0,
      };
      const next = { ...prev };

      if (event.phase === "enqueued") {
        if (event.queue_size != null) next.queue_size = event.queue_size;
      } else if (event.phase === "started") {
        next.started = prev.started + 1;
        // An item leaving the queue: the backend sends the depth only when it enqueues, so without
        // this the queue length never falls.
        next.queue_size = event.queue_size != null ? event.queue_size : Math.max(0, prev.queue_size - 1);
      } else if (event.phase === "completed") {
        next.completed = prev.completed + 1;
        if (event.duration_ms != null) {
          next.last_duration_ms = event.duration_ms;
          next._totalDuration = (prev._totalDuration || 0) + event.duration_ms;
          next._samples = (prev._samples || 0) + 1;
          next.avg_duration_ms = next._totalDuration / next._samples;
        }
      } else if (event.phase === "failed") {
        next.failed = prev.failed + 1;
      }

      return { ...state, pipelineStats: { ...state.pipelineStats, [stage]: next } };
    }

    case "CANDIDATE_EVALUATED": {
      if (!event.candidates?.length) return state;

      const additions = event.candidates.map((c) => ({
        parent_id: event.parent_id,
        decision: event.decision,
        url: c.url,
        nlp_score: c.nlp_score,
        nlp_breakdown: c.nlp_breakdown,
        ts: event.ts,
      }));

      let candidates;
      if (state._owned) {
        candidates = state.candidates;
        for (const a of additions) candidates.push(a);
      } else candidates = state.candidates.concat(additions);
      if (candidates.length > MAX_CANDIDATES) {
        if (state._owned) candidates.splice(0, candidates.length - MAX_CANDIDATES);
        else candidates = candidates.slice(candidates.length - MAX_CANDIDATES);
      }
      return { ...state, candidates };
    }

    case "NODE_SCORED_DETAIL": {
      if (!event.node_id) return state;
      const { type, ts, ...detail } = event; // eslint-disable-line no-unused-vars
      if (state._owned) {
        state.nodeDetails[event.node_id] = detail;
        return { ...state };
      }
      return { ...state, nodeDetails: { ...state.nodeDetails, [event.node_id]: detail } };
    }

    case "NODE_ERROR": {
      const entry = {
        node_id: event.node_id ?? null,
        stage: event.stage,
        error_type: event.error_type,
        error_message: event.error_message,
        ts: event.ts,
      };
      let errors;
      if (state._owned) {
        errors = state.errors;
        errors.push(entry);
      } else errors = state.errors.concat([entry]);
      if (errors.length > MAX_ERRORS) {
        if (state._owned) errors.splice(0, errors.length - MAX_ERRORS);
        else errors = errors.slice(errors.length - MAX_ERRORS);
      }
      return { ...state, errors };
    }

    // Socket health is tracked separately from crawl lifecycle (`status`)
    // -- V1 appended these to the event log for the timeline to show but
    // never actually updated any state, so a dropped connection during a
    // long crawl looked identical to a healthy one.
    // A feed that opens belongs to the crawl running now, so what is known of the last one goes.
    case "__WS_CONNECTED":
      return { ...state, connectionStatus: "CONNECTED", subsystems: {} };
    case "__WS_DISCONNECTED":
      return { ...state, connectionStatus: "DISCONNECTED" };

    // Raised by this client when the user's stop request was accepted, so the status can say
    // "stopped by you" and not "finished": the backend's CRAWL_STOPPED does not say who asked.
    case "__USER_STOPPED":
      return { ...state, stopped_by_user: true };

    // Raised by this client when the feed closed without a CRAWL_STOPPED and the backend says no
    // crawl is running: a crash closes the feed before it can say anything. Ignored once the feed
    // is open again or the stop is already known, so a late answer cannot end the next crawl.
    case "__CRAWL_ENDED": {
      if (state.status !== "RUNNING" || state.connectionStatus !== "DISCONNECTED") return state;
      return {
        ...state,
        status: COMPLETED_STATES.has(event.crawl_state) ? "STOPPED" : "FAILED",
        stopped_by_user: state.stopped_by_user || event.crawl_state === "stopped",
      };
    }

    case "SUBSYSTEM_STATUS": {
      const { entry } = event;
      if (!entry?.subsystem) return state;
      return { ...state, subsystems: { ...state.subsystems, [entry.subsystem]: entry } };
    }

    // The backend's whole board, asked for when the feed opened.
    case "__STATUS_BOARD":
      return { ...state, subsystems: withBoard(state.subsystems, event.board) };

    default:
      return state;
  }
}

// ─────────────────────────────────────────────────────────────
// Replay — checkpoint-assisted seeking
//
// V1 rebuilt state by replaying the *entire* event log from scratch on
// every seek, which is fine at a few hundred events and becomes the
// bottleneck on a real crawl's low thousands. `crawlReducer` below checkpoints a state reference every
// SNAPSHOT_INTERVAL events; replayTo() restores the nearest checkpoint at
// or before the target index and replays only the remainder.
// ─────────────────────────────────────────────────────────────

// A private, mutable working copy of the parts of state that grow with the crawl. A run of
// events applied against it costs O(events), not O(events x pages): the usual one-copy-per-event
// discipline is what makes a large crawl crawl. `_owned` tells applyEvent it may mutate in place.
function ownedCopy(state) {
  return {
    ...state,
    nodes: new Map(state.nodes),
    edges: new Set(state.edges),
    nodeDetails: { ...state.nodeDetails },
    candidates: state.candidates.slice(),
    errors: state.errors.slice(),
    pipelineStats: { ...state.pipelineStats },
    _owned: true,
  };
}

// A frozen copy for storing (checkpoints) or returning: same shape, nothing shared with the working copy.
function frozenCopy(working) {
  const { _owned, ...rest } = working;
  return {
    ...rest,
    nodes: new Map(working.nodes),
    edges: new Set(working.edges),
    nodeDetails: { ...working.nodeDetails },
    candidates: working.candidates.slice(),
    errors: working.errors.slice(),
    pipelineStats: { ...working.pipelineStats },
  };
}

function replayTo(state, index) {
  const clampedIndex = Math.max(-1, Math.min(index, state.eventLog.length - 1));

  let startIndex = -1;
  let base = { ...INITIAL_STATE, eventLog: state.eventLog, _checkpoints: state._checkpoints };

  // Checkpoints are stored in increasing index order and there are at
  // most (eventLog.length / SNAPSHOT_INTERVAL) of them -- a linear scan
  // from the end is simple and, at realistic crawl sizes, effectively
  // instant; this isn't a hot path frequent enough to justify a binary
  // search over a list that's a few dozen entries long even for a huge crawl.
  for (let i = state._checkpoints.length - 1; i >= 0; i--) {
    const cp = state._checkpoints[i];
    if (cp.index <= clampedIndex) {
      base = { ...cp.state, eventLog: state.eventLog, _checkpoints: state._checkpoints };
      startIndex = cp.index;
      break;
    }
  }

  if (startIndex + 1 > clampedIndex) return base;
  let result = ownedCopy(base);
  for (let i = startIndex + 1; i <= clampedIndex; i++) {
    result = applyEvent(result, state.eventLog[i]);
  }
  const { _owned, ...done } = result;
  return done;
}

// ─────────────────────────────────────────────────────────────
// Reducer -- every WS event and the replay controls flow through here
// ─────────────────────────────────────────────────────────────

export function crawlReducer(state, action) {
  // ── Forget this session: the sample gives way to a real crawl ──
  if (action.type === "__RESET") return INITIAL_STATE;

  // ── Several live events applied in one render ──────────────
  if (action.type === "__BATCH") {
    let working = ownedCopy(state);
    const entries = [];
    let checkpoints = state._checkpoints;
    const base = state.eventLog.length;
    for (const ev of action.events) {
      working = applyEvent(working, ev);
      entries.push({ ...ev, _receivedAt: ev._receivedAt ?? Date.now() });
      const length = base + entries.length;
      if (length % SNAPSHOT_INTERVAL === 0) {
        checkpoints = [...checkpoints, { index: length - 1, state: frozenCopy(working) }];
        if (checkpoints.length > MAX_CHECKPOINTS)
          checkpoints = checkpoints.filter((_, i) => i % 2 === 1 || i === checkpoints.length - 1);
      }
    }
    return {
      ...frozenCopy(working),
      eventLog: state.eventLog.concat(entries),
      _checkpoints: checkpoints,
      _replayIndex: null,
    };
  }

  // ── Replay forward up to index ─────────────────────────────
  if (action.type === "__REPLAY_SEEK") {
    const replayed = replayTo(state, action.index);
    return {
      ...replayed,
      eventLog: state.eventLog,
      _checkpoints: state._checkpoints,
      _replayIndex: action.index,
    };
  }

  // ── Exit replay → rebuild live state ───────────────────────
  if (action.type === "__REPLAY_EXIT") {
    const live = replayTo(state, state.eventLog.length - 1);
    return {
      ...live,
      eventLog: state.eventLog,
      _checkpoints: state._checkpoints,
      _replayIndex: null,
    };
  }

  // ── Normal event append ────────────────────────────────────
  const next = applyEvent(state, action);

  const entry = {
    ...action,
    _receivedAt: action._receivedAt ?? Date.now(),
  };

  const eventLog = [...state.eventLog, entry];

  // Checkpoint every SNAPSHOT_INTERVAL live events. The checkpoint stores
  // a *reference* to `next` (not a clone) -- safe because every case above
  // already returns a fresh object/Map/Set rather than mutating `state`,
  // so this reference can never be invalidated by a later action.
  let _checkpoints = state._checkpoints;
  if (eventLog.length % SNAPSHOT_INTERVAL === 0) {
    _checkpoints = [...state._checkpoints, { index: eventLog.length - 1, state: next }];
    // Each checkpoint pins a full copy of the node map. On a very long crawl, keep memory bounded
    // by thinning to every other checkpoint; a seek then replays a few hundred more events at most.
    if (_checkpoints.length > MAX_CHECKPOINTS)
      _checkpoints = _checkpoints.filter((_, i) => i % 2 === 1 || i === _checkpoints.length - 1);
  }

  return {
    ...next,
    eventLog,
    _checkpoints,
    _replayIndex: null,
  };
}
