import { describe, it, expect } from "vitest";
import { applyEvent } from "./applyEvent";
import { INITIAL_STATE } from "./crawlState";
import { crawlReducer, MAX_CHECKPOINTS, SNAPSHOT_INTERVAL } from "./reducer";

function nodeAdded(id, parentId, ts) {
  return {
    type: "NODE_ADDED",
    ts,
    node: {
      node_id: String(id),
      url: `http://x/${id}`,
      depth: 0,
      priority: 0.5,
      llm_score: 0,
      parent_id: parentId ? String(parentId) : null,
      state: "CREATED",
      created_at: ts,
    },
  };
}

function bruteForceReplay(eventLog, index) {
  const slice = eventLog.slice(0, index + 1);
  return slice.reduce((s, ev) => applyEvent(s, ev), { ...INITIAL_STATE, eventLog });
}

describe("crawlReducer — V2 message types", () => {
  it("PIPELINE_EVENT tracks started/completed/failed counts and running average duration", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "scoring", phase: "started", node_id: "1" });
    state = crawlReducer(state, {
      type: "PIPELINE_EVENT",
      stage: "scoring",
      phase: "completed",
      node_id: "1",
      duration_ms: 10,
    });
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "scoring", phase: "started", node_id: "2" });
    state = crawlReducer(state, {
      type: "PIPELINE_EVENT",
      stage: "scoring",
      phase: "completed",
      node_id: "2",
      duration_ms: 20,
    });

    expect(state.pipelineStats.scoring.started).toBe(2);
    expect(state.pipelineStats.scoring.completed).toBe(2);
    expect(state.pipelineStats.scoring.avg_duration_ms).toBe(15);
    expect(state.pipelineStats.scoring.last_duration_ms).toBe(20);
  });

  it("the queue length falls when an item starts, never below zero, unless the event carries the depth", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "request", phase: "enqueued", queue_size: 2 });
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "request", phase: "started", node_id: "1" });
    expect(state.pipelineStats.request.queue_size).toBe(1);

    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "request", phase: "started", node_id: "2" });
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "request", phase: "started", node_id: "3" });
    expect(state.pipelineStats.request.queue_size).toBe(0);

    state = crawlReducer(state, {
      type: "PIPELINE_EVENT",
      stage: "request",
      phase: "started",
      node_id: "4",
      queue_size: 7,
    });
    expect(state.pipelineStats.request.queue_size).toBe(7);
  });

  it("a completed tick without a duration still counts and leaves the average empty", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "filtering", phase: "started", node_id: "1" });
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "filtering", phase: "completed", node_id: "1" });

    expect(state.pipelineStats.filtering.completed).toBe(1);
    expect(state.pipelineStats.filtering.avg_duration_ms).toBeNull();
  });

  it("CANDIDATE_EVALUATED records dropped/trusted candidates without promoting them to nodes", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, nodeAdded(1, null, 1));
    state = crawlReducer(state, {
      type: "CANDIDATE_EVALUATED",
      parent_id: "1",
      decision: "dropped",
      candidates: [{ url: "http://x/dropped", nlp_score: 0.05, nlp_breakdown: {} }],
    });
    expect(state.candidates).toHaveLength(1);
    expect(state.candidates[0].decision).toBe("dropped");
    expect(state.nodes.has("http://x/dropped")).toBe(false);
    expect(state.nodes.size).toBe(1); // only the real node from NODE_ADDED
  });

  it("NODE_SCORED_DETAIL is keyed by node_id and NODE_ERROR is bounded/appended", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, {
      type: "NODE_SCORED_DETAIL",
      node_id: "1",
      nlp_score: 0.8,
      llm_score: 7,
      priority: 0.9,
    });
    expect(state.nodeDetails["1"]).toMatchObject({ nlp_score: 0.8, llm_score: 7, priority: 0.9 });

    state = crawlReducer(state, {
      type: "NODE_ERROR",
      node_id: "1",
      stage: "request",
      error_type: "TimeoutError",
      error_message: "boom",
    });
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0].error_message).toBe("boom");
  });

  it("tracks connection status separately from crawl status (regression test for §A.1.9)", () => {
    let state = INITIAL_STATE;
    state = crawlReducer(state, { type: "__WS_DISCONNECTED" });
    expect(state.connectionStatus).toBe("DISCONNECTED");
    expect(state.status).toBe("IDLE"); // untouched -- crawl lifecycle is independent of socket health
  });
});

describe("crawlReducer — stop detail", () => {
  it("CRAWL_STOPPED keeps the detail next to the reason, and a new snapshot clears it", () => {
    let state = crawlReducer(INITIAL_STATE, {
      type: "CRAWL_STOPPED",
      reason: "MAX_NODES",
      detail: "Reached 500 pages",
    });
    expect(state.stop_reason).toBe("MAX_NODES");
    expect(state.stop_detail).toBe("Reached 500 pages");

    state = crawlReducer(state, { type: "SNAPSHOT_FULL", nodes: [], status: "RUNNING" });
    expect(state.stop_detail).toBeNull();
  });

  it("replay restores the detail", () => {
    const log = [
      { type: "SNAPSHOT_FULL", nodes: [], status: "RUNNING" },
      { type: "CRAWL_STOPPED", reason: "MAX_NODES", detail: "Reached 500 pages" },
    ];
    let state = INITIAL_STATE;
    for (const ev of log) state = crawlReducer(state, ev);
    state = crawlReducer(state, { type: "__REPLAY_SEEK", index: 0 });
    expect(state.stop_detail).toBeNull();
    state = crawlReducer(state, { type: "__REPLAY_SEEK", index: 1 });
    expect(state.stop_detail).toBe("Reached 500 pages");
  });
});

describe("crawlReducer — stopped by the user", () => {
  it("__USER_STOPPED marks the stop as the user's, whichever of it and CRAWL_STOPPED arrives first", () => {
    const asked = crawlReducer(INITIAL_STATE, { type: "__USER_STOPPED" });
    expect(asked.stopped_by_user).toBe(true);

    const stopped = crawlReducer(asked, { type: "CRAWL_STOPPED", reason: "USER_REQUEST" });
    expect(stopped.status).toBe("STOPPED");
    expect(stopped.stopped_by_user).toBe(true);

    const other = crawlReducer(crawlReducer(INITIAL_STATE, { type: "CRAWL_STOPPED", reason: "MAX_NODES" }), {
      type: "__USER_STOPPED",
    });
    expect(other.stopped_by_user).toBe(true);
  });

  it("a snapshot of a new crawl clears the mark", () => {
    const asked = crawlReducer(INITIAL_STATE, { type: "__USER_STOPPED" });
    const next = crawlReducer(asked, { type: "SNAPSHOT_FULL", nodes: [], status: "RUNNING" });
    expect(next.stopped_by_user).toBe(false);
  });
});

describe("crawlReducer — SNAPSHOT_FULL", () => {
  it("carries the completed counts, and a stage with no timing does not dilute later averages", () => {
    let state = crawlReducer(INITIAL_STATE, {
      type: "SNAPSHOT_FULL",
      nodes: [],
      pipeline_stats: {
        filtering: { started: 4, completed: 4, failed: 0, queue_size: 0, avg_duration_ms: null },
        scoring: { started: 2, completed: 2, failed: 0, queue_size: 0, avg_duration_ms: 10 },
      },
    });
    expect(state.pipelineStats.filtering.completed).toBe(4);

    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "filtering", phase: "completed", duration_ms: 30 });
    state = crawlReducer(state, { type: "PIPELINE_EVENT", stage: "scoring", phase: "completed", duration_ms: 40 });

    expect(state.pipelineStats.filtering.avg_duration_ms).toBe(30);
    expect(state.pipelineStats.scoring.avg_duration_ms).toBeCloseTo(20);
  });

  it("rebuilds the edges from the parent of every node, so a late joiner sees the same graph", () => {
    const nodes = [
      { node_id: "1", parent_id: null, state: "EXPANDED" },
      { node_id: "2", parent_id: "1", state: "SCORED" },
      { node_id: "3", parent_id: "1", state: "FETCHED" },
      { node_id: "4", parent_id: "2", state: "CREATED" },
    ];
    const joined = crawlReducer(INITIAL_STATE, { type: "SNAPSHOT_FULL", status: "RUNNING", nodes });
    const live = nodes.reduce((s, n) => crawlReducer(s, { type: "NODE_ADDED", node: n }), INITIAL_STATE);

    expect([...joined.edges].sort()).toEqual(["1→2", "1→3", "2→4"]);
    expect([...joined.edges].sort()).toEqual([...live.edges].sort());
  });

  it("forgets how long the last crawl took, which a crawl that is cut off would otherwise show as its own", () => {
    const ended = crawlReducer(INITIAL_STATE, { type: "CRAWL_STOPPED", reason: "MAX_NODES", duration: 65 });
    const next = crawlReducer(ended, { type: "SNAPSHOT_FULL", status: "RUNNING", nodes: [] });
    expect(next.duration_seconds).toBeNull();
  });

  it("drops the edges of an earlier crawl when a new snapshot arrives", () => {
    const first = crawlReducer(INITIAL_STATE, add("a"));
    const withEdge = crawlReducer(first, add("b", "a"));
    const next = crawlReducer(withEdge, { type: "SNAPSHOT_FULL", status: "RUNNING", nodes: [] });
    expect(next.edges.size).toBe(0);
  });
});

describe("crawlReducer — replay correctness (regression test for §A.1.8 perf fix)", () => {
  it("checkpoint-assisted __REPLAY_SEEK matches brute-force full replay at every boundary", () => {
    let state = INITIAL_STATE;
    const NUM_NODES = 850; // spans multiple SNAPSHOT_INTERVAL (200) checkpoints

    for (let i = 1; i <= NUM_NODES; i++) {
      const parent = i === 1 ? null : Math.max(1, i - 3);
      state = crawlReducer(state, nodeAdded(i, parent, 1000 + i));
      state = crawlReducer(state, {
        type: "PIPELINE_EVENT",
        stage: "scoring",
        phase: "completed",
        node_id: String(i),
        duration_ms: 5 + (i % 7),
      });
      if (i % 5 === 0) {
        state = crawlReducer(state, {
          type: "CANDIDATE_EVALUATED",
          parent_id: String(i),
          decision: i % 10 === 0 ? "dropped" : "trusted_no_llm",
          candidates: [{ url: `http://x/${i}-cand`, nlp_score: 0.3, nlp_breakdown: {} }],
        });
      }
      state = crawlReducer(state, { type: "NODE_STATE_CHANGED", node_id: String(i), state: "FETCHED" });
    }

    expect(state._checkpoints.length).toBeGreaterThan(1);

    const targets = [3, 199, 200, 201, 450, 799, 800, 801, state.eventLog.length - 1];
    for (const t of targets) {
      const viaCheckpoint = crawlReducer(state, { type: "__REPLAY_SEEK", index: t });
      const viaBruteForce = bruteForceReplay(state.eventLog, t);

      expect(viaCheckpoint.nodes.size).toBe(viaBruteForce.nodes.size);
      expect(viaCheckpoint.candidates.length).toBe(viaBruteForce.candidates.length);
      expect(viaCheckpoint.pipelineStats.scoring).toEqual(viaBruteForce.pipelineStats.scoring);
      expect(viaCheckpoint.nodes.get("500")).toEqual(viaBruteForce.nodes.get("500"));
    }
  });

  it("__REPLAY_EXIT restores exactly the live state", () => {
    let state = INITIAL_STATE;
    for (let i = 1; i <= 30; i++) {
      state = crawlReducer(state, nodeAdded(i, i === 1 ? null : i - 1, 1000 + i));
    }
    const exited = crawlReducer(state, { type: "__REPLAY_EXIT" });
    expect(exited.nodes.size).toBe(state.nodes.size);
    expect(exited._replayIndex).toBeNull();
  });
});

// Batched dispatch: the path a large crawl takes.
const add = (id, parent = null) => ({ type: "NODE_ADDED", node: { node_id: id, parent_id: parent, state: "CREATED" } });

describe("crawlReducer batching", () => {
  it("applies a batch of live events as if they were dispatched one by one", () => {
    const events = [add("a"), add("b", "a"), add("c", "a")];
    const one = events.reduce(crawlReducer, INITIAL_STATE);
    const batch = crawlReducer(INITIAL_STATE, { type: "__BATCH", events });
    expect([...batch.nodes.keys()]).toEqual([...one.nodes.keys()]);
    expect([...batch.edges]).toEqual([...one.edges]);
    expect(batch.eventLog.length).toBe(3);
  });

  it("does not mutate the state it was given, and matches one-by-one dispatch on mixed events", () => {
    const events = [
      add("a"),
      add("b", "a"),
      { type: "NODE_STATE_CHANGED", node_id: "b", state: "SCORED" },
      { type: "NODE_SCORED_DETAIL", node_id: "b", nlp_score: 0.5, priority: 3 },
      { type: "CANDIDATE_EVALUATED", parent_id: "a", decision: "dropped", candidates: [{ url: "/x", nlp_score: 0.1 }] },
      { type: "NODE_ERROR", node_id: "b", stage: "fetch", error_type: "E", error_message: "boom" },
    ];
    const start = [add("seed")].reduce(crawlReducer, INITIAL_STATE);
    const snapshot = {
      nodes: [...start.nodes.keys()],
      candidates: start.candidates.length,
      details: Object.keys(start.nodeDetails).length,
      errors: start.errors.length,
    };
    const one = events.reduce(crawlReducer, start);
    const batch = crawlReducer(start, { type: "__BATCH", events });
    expect([...start.nodes.keys()]).toEqual(snapshot.nodes);
    expect(start.candidates.length).toBe(snapshot.candidates);
    expect(Object.keys(start.nodeDetails).length).toBe(snapshot.details);
    expect(start.errors.length).toBe(snapshot.errors);
    expect(batch.nodes.get("b").state).toBe("SCORED");
    expect(batch.nodeDetails.b).toEqual(one.nodeDetails.b);
    expect(batch.candidates).toEqual(one.candidates);
    expect(batch.errors).toEqual(one.errors);
  });

  it("keeps the parts no event touched as the same objects, so nothing is computed from them again", () => {
    const start = crawlReducer(INITIAL_STATE, add("a"));
    const ticks = [1, 2].map(() => ({ type: "PIPELINE_EVENT", stage: "scoring", phase: "started" }));
    const next = crawlReducer(start, { type: "__BATCH", events: ticks });
    expect(next.pipelineStats.scoring.started).toBe(2);
    expect(next.nodes).toBe(start.nodes);
    expect(next.candidates).toBe(start.candidates);
  });

  it("keeps the checkpoint list bounded on a very long crawl, and seeking still lands on the right state", () => {
    const total = SNAPSHOT_INTERVAL * (MAX_CHECKPOINTS + 40);
    const events = Array.from({ length: total }, (_, i) => add(`n${i}`, i ? `n${i - 1}` : null));
    let state = INITIAL_STATE;
    for (let i = 0; i < events.length; i += 500)
      state = crawlReducer(state, { type: "__BATCH", events: events.slice(i, i + 500) });
    expect(state._checkpoints.length).toBeLessThanOrEqual(MAX_CHECKPOINTS);
    const target = Math.floor(total / 2);
    const seeked = crawlReducer(state, { type: "__REPLAY_SEEK", index: target });
    expect(seeked.nodes.size).toBe(target + 1);
    expect(seeked._replayIndex).toBe(target);
  });
});

describe("crawlReducer: a crawl that ended without CRAWL_STOPPED", () => {
  const cutOff = [{ type: "SNAPSHOT_FULL", nodes: [], status: "RUNNING" }, { type: "__WS_DISCONNECTED" }].reduce(
    crawlReducer,
    INITIAL_STATE,
  );
  const ended = (state, crawlState) => crawlReducer(state, { type: "__CRAWL_ENDED", crawl_state: crawlState });

  it.each([
    ["failed", "FAILED", false],
    ["idle", "FAILED", false], // the backend restarted and knows no crawl
    ["finished", "STOPPED", false],
    ["stopped", "STOPPED", true],
  ])("the backend's %s becomes %s", (crawlState, status, stoppedByUser) => {
    expect(ended(cutOff, crawlState)).toMatchObject({ status, stopped_by_user: stoppedByUser });
  });

  it("a late answer changes nothing once the next crawl's feed is open", () => {
    const next = crawlReducer(cutOff, { type: "__WS_CONNECTED" });
    expect(ended(next, "failed").status).toBe("RUNNING");
  });

  it("does not replace a stop that was already reported", () => {
    const stopped = crawlReducer(cutOff, { type: "CRAWL_STOPPED", reason: "MAX_NODES_REACHED" });
    expect(ended(stopped, "failed").status).toBe("STOPPED");
  });
});

describe("the status of the crawl's parts", () => {
  const entry = (subsystem, state) => ({ subsystem, state, reason: null, since: 1, retry_at: null, facts: {} });
  const live = { type: "SUBSYSTEM_STATUS", ts: 1, entry: entry("fetch", "waiting") };
  const board = {
    type: "__STATUS_BOARD",
    board: { subsystems: { embedder: entry("embedder", "ready"), fetch: entry("fetch", "ready") } },
  };

  it("keeps the last entry of each part, and the board only fills what live messages left open", () => {
    const state = [live, board].reduce(crawlReducer, INITIAL_STATE);
    expect(state.subsystems.fetch.state).toBe("waiting");
    expect(state.subsystems.embedder.state).toBe("ready");
  });

  it("forgets the last crawl's parts when a new feed opens, and keeps them when it closes", () => {
    const closed = [live, { type: "__WS_DISCONNECTED" }].reduce(crawlReducer, INITIAL_STATE);
    expect(closed.subsystems.fetch.state).toBe("waiting");
    expect(crawlReducer(closed, { type: "__WS_CONNECTED" }).subsystems).toEqual({});
  });
});
