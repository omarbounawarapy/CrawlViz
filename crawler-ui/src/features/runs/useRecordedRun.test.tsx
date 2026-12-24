import { act, renderHook, waitFor } from "@testing-library/react";
import { useReducer } from "react";
import { describe, expect, it, vi } from "vitest";
import { crawlReducer, INITIAL_STATE } from "../crawl-session";
import { requestText } from "../../shared/api";
import type { RunSummary } from "./api";
import { useRecordedRun } from "./useRecordedRun";

vi.mock("../../shared/api", async (original) => ({ ...(await original<object>()), requestText: vi.fn() }));

const NODE = { node_id: "0", url: "http://x/0", depth: 0, parent_id: null, state: "CREATED", created_at: 1 };
const SNAPSHOT = { type: "SNAPSHOT_FULL", status: "RUNNING", nodes: [], metrics: null };
const ADDED = { type: "NODE_ADDED", ts: 1, node: NODE };
const STOPPED = { type: "CRAWL_STOPPED", ts: 2, reason: "MAX_NODES_REACHED" };
const run = (end_reason: string | null) =>
  ({ run_id: "a b", started_at: 0.5, end_reason, recording: false }) as RunSummary;

const serve = (...events: object[]) =>
  vi.mocked(requestText).mockResolvedValue(events.map((event) => JSON.stringify(event)).join("\n") + '\n{"type": "NO');

// The reducer is still JavaScript, so the parts of its state read here are typed by hand.
interface CrawlState {
  nodes: Map<string, unknown>;
  status: string;
  eventLog: { _receivedAt: number }[];
}
type Reducer = (state: CrawlState, action: object) => CrawlState;

function setup() {
  return renderHook(() => {
    const [state, dispatch] = useReducer(crawlReducer as Reducer, INITIAL_STATE as unknown as CrawlState);
    return { state, recorded: useRecordedRun(dispatch) };
  });
}

describe("useRecordedRun", () => {
  it("shows the run as the crawl left it, ready to be played back", async () => {
    serve(SNAPSHOT, ADDED, STOPPED);
    const { result } = setup();
    await act(() => result.current.recorded.open(run("MAX_NODES_REACHED")));
    await waitFor(() => {
      expect(result.current.state.nodes.size).toBe(1);
    });
    expect(requestText).toHaveBeenCalledWith("GET", "/api/v2/runs/a%20b/events", expect.anything());
    expect(result.current.state.status).toBe("STOPPED");
    // The timeline tells when each event happened, not when the run was opened.
    expect(result.current.state.eventLog.map((event) => event._receivedAt)).toEqual([500, 1000, 2000]);
  });

  it("does not show a run that was cut off as still crawling", async () => {
    serve(SNAPSHOT, ADDED);
    const { result } = setup();
    await act(() => result.current.recorded.open(run(null)));
    await waitFor(() => {
      expect(result.current.state.status).toBe("FAILED");
    });
  });

  it("clears the graph when the run is closed", async () => {
    serve(SNAPSHOT, ADDED, STOPPED);
    const { result } = setup();
    await act(() => result.current.recorded.open(run("MAX_NODES_REACHED")));
    await waitFor(() => {
      expect(result.current.state.nodes.size).toBe(1);
    });
    act(() => {
      result.current.recorded.close();
    });
    expect(result.current.recorded.run).toBeNull();
    expect(result.current.state.nodes.size).toBe(0);
  });

  it("leaves the screen as it is when the run cannot be loaded", async () => {
    vi.mocked(requestText).mockRejectedValue(new Error("gone"));
    const { result } = setup();
    await expect(result.current.recorded.open(run(null))).rejects.toThrow("gone");
    expect(result.current.recorded.run).toBeNull();
  });
});
