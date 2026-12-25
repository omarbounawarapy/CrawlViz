import { StrictMode } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, act } from "@testing-library/react";
import { must } from "../../../test/sketch";
import type { EventDispatch } from "../model/crawlEvents";
import { useCrawlStream } from "./useCrawlStream";

const sockets: FakeSocket[] = [];
class FakeSocket {
  static CLOSED = 3;
  readyState = 0;
  closed = false;
  onclose?: () => void;
  onmessage?: (message: { data: string }) => void;
  constructor(readonly url: string) {
    sockets.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = FakeSocket.CLOSED;
    queueMicrotask(() => this.onclose?.());
  }
}

const atTest = () => Promise.resolve("ws://test");
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

interface HarnessProps {
  dispatch: EventDispatch;
  findUrl?: (() => Promise<string>) | null;
}

function Harness({ dispatch, findUrl = atTest }: HarnessProps) {
  useCrawlStream(dispatch, findUrl);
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
    const dispatch = vi.fn<EventDispatch>();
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

  it("opens nothing without an address to ask for, and drops the open socket when that is taken away", async () => {
    const dispatch = vi.fn<EventDispatch>();
    const { rerender } = render(<Harness dispatch={dispatch} />);
    await settle();
    expect(sockets).toHaveLength(1);

    rerender(<Harness dispatch={dispatch} findUrl={null} />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.closed).toBe(true);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("tries every second for the feed of a crawl that was just started", async () => {
    const refuse = () => {
      must(sockets.at(-1)).close();
    };
    const dispatch = vi.fn<EventDispatch>();
    const { result } = renderHook(() => useCrawlStream(dispatch, atTest));
    await settle();
    // Idle long enough for the wait between tries to grow to its longest.
    for (let i = 0; i < 6; i++) {
      refuse();
      await act(() => vi.advanceTimersByTimeAsync(15_000));
    }
    refuse();
    await act(() => vi.advanceTimersByTimeAsync(0));
    const idle = sockets.length;

    act(() => {
      result.current();
    });
    await settle();
    expect(sockets).toHaveLength(idle + 1);
    for (let i = 1; i <= 4; i++) {
      refuse();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(sockets).toHaveLength(idle + 1 + i);
    }
  });

  it("asks for the address again before every try, so a crawl on another port is found", async () => {
    let port = 8765;
    const findUrl = () => Promise.resolve(`ws://test:${String(port)}`);
    const dispatch = vi.fn<EventDispatch>();
    renderHook(() => useCrawlStream(dispatch, findUrl));
    await settle();
    port = 9000;
    must(sockets[0]).close();
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(sockets.map((socket) => socket.url)).toEqual(["ws://test:8765", "ws://test:9000"]);
  });

  it("tries again when the backend cannot give the address", async () => {
    const findUrl = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue("ws://test");
    const dispatch = vi.fn<EventDispatch>();
    renderHook(() => useCrawlStream(dispatch, findUrl));
    await settle();
    expect(sockets).toHaveLength(0);

    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(sockets).toHaveLength(1);
  });

  it("drops an address that arrives after a newer try or after the page is gone", async () => {
    const answers: ((url: string) => void)[] = [];
    const findUrl = () =>
      new Promise<string>((resolve) => {
        answers.push(resolve);
      });
    const dispatch = vi.fn<EventDispatch>();
    const { result, unmount } = renderHook(() => useCrawlStream(dispatch, findUrl));
    act(() => {
      result.current();
    });
    must(answers[0])("ws://old");
    must(answers[1])("ws://new");
    await settle();
    expect(sockets.map((socket) => socket.url)).toEqual(["ws://new"]);

    act(() => {
      must(sockets[0]).close();
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    unmount();
    must(answers[2])("ws://late");
    await settle();
    expect(sockets).toHaveLength(1);
  });
});
