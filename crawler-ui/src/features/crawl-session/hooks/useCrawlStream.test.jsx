import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, act } from "@testing-library/react";
import { useCrawlStream } from "./useCrawlStream";

const sockets = [];
class FakeSocket {
  static CLOSED = 3;
  readyState = 0;
  constructor(url) {
    this.url = url;
    this.closed = false;
    sockets.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = FakeSocket.CLOSED;
    queueMicrotask(() => this.onclose?.());
  }
}

function Harness({ dispatch, url = "ws://test" }) {
  useCrawlStream(dispatch, url);
  return null;
}

describe("useCrawlStream under StrictMode", () => {
  beforeEach(() => {
    sockets.length = 0;
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps one live socket, so each message is dispatched once", async () => {
    const dispatch = vi.fn();
    render(
      <StrictMode>
        <Harness dispatch={dispatch} />
      </StrictMode>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    const live = sockets.filter((s) => !s.closed);
    expect(live).toHaveLength(1);

    const msg = JSON.stringify({ type: "PIPELINE_EVENT", stage: "request", phase: "started", node_id: "1" });
    for (const s of sockets) s.onmessage?.({ data: msg });
    const pipeline = dispatch.mock.calls.filter(([e]) => e.type === "PIPELINE_EVENT");
    expect(pipeline).toHaveLength(1);
  });

  it("opens nothing for a null URL, and drops the open socket when the URL becomes null", async () => {
    const dispatch = vi.fn();
    const { rerender } = render(<Harness dispatch={dispatch} />);
    expect(sockets).toHaveLength(1);

    rerender(<Harness dispatch={dispatch} url={null} />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(sockets).toHaveLength(1);
    expect(sockets[0].closed).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("tries every second for the feed of a crawl that was just started", async () => {
    const refuse = () => sockets.at(-1).close();
    const { result } = renderHook(() => useCrawlStream(vi.fn(), "ws://test"));
    // Idle long enough for the wait between tries to grow to its longest.
    for (let i = 0; i < 6; i++) {
      refuse();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
    }
    refuse();
    await act(() => vi.advanceTimersByTimeAsync(0));
    const idle = sockets.length;

    act(() => result.current());
    expect(sockets).toHaveLength(idle + 1);
    for (let i = 1; i <= 4; i++) {
      refuse();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(sockets).toHaveLength(idle + 1 + i);
    }
  });
});
