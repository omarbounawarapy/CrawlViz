import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LoggedEvent } from "../crawl-session";
import TimelineDock from "./TimelineDock";

const TICK_MS = 80;
const found = (id: number) =>
  ({
    type: "NODE_ADDED",
    ts: id,
    node: { node_id: String(id), url: `/${String(id)}` },
    _receivedAt: id,
  }) as LoggedEvent;
const LOG = Array.from({ length: 30 }, (_, id) => found(id));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function dock(replayIndex: number | null, recorded = false) {
  const onSeek = vi.fn();
  const onExitReplay = vi.fn();
  const at = (index: number | null) => (
    <TimelineDock
      eventLog={LOG}
      replayIndex={index}
      onSeek={onSeek}
      onExitReplay={onExitReplay}
      expanded={false}
      onToggleExpanded={vi.fn()}
      recorded={recorded}
    />
  );
  const { rerender } = render(at(replayIndex));
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  return {
    onSeek,
    onExitReplay,
    press,
    moveTo: (index: number | null) => {
      rerender(at(index));
    },
  };
}
const tick = () => {
  act(() => {
    vi.advanceTimersByTime(TICK_MS);
  });
};

it("plays from the first event and hands back to live at the end", () => {
  const { onSeek, onExitReplay, press, moveTo } = dock(null);
  press("Play replay");
  expect(onSeek).toHaveBeenLastCalledWith(0);
  moveTo(0);
  tick();
  expect(onSeek).toHaveBeenLastCalledWith(1);
  moveTo(LOG.length - 2);
  tick();
  expect(onExitReplay).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Play replay" })).toBeTruthy();
});

it("goes faster at each press of the speed, and back to normal after the fastest", () => {
  const { onSeek, press, moveTo } = dock(0);
  press("Playback speed 1 times, press to change");
  press("Play replay");
  moveTo(0);
  tick();
  expect(onSeek).toHaveBeenLastCalledWith(4);
  press("Playback speed 4 times, press to change");
  press("Playback speed 16 times, press to change");
  expect(screen.getByRole("button", { name: /Playback speed 1 times/ })).toBeTruthy();
});

it("a step by hand stops the playback", () => {
  const { onSeek, press, moveTo } = dock(5);
  press("Play replay");
  press("Next event");
  expect(onSeek).toHaveBeenLastCalledWith(6);
  moveTo(6);
  onSeek.mockClear();
  tick();
  expect(onSeek).not.toHaveBeenCalled();
});

it("says where the replay stands and how many pages were found by then", () => {
  dock(4);
  expect(screen.getByRole("status").textContent).toBe("Event 5 of 30");
  expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toMatch(/^Event 5 of 30, 5 pages found, at /);
});

it("a recording ends; it is not live", () => {
  dock(null, true);
  expect(screen.getByText("End")).toBeTruthy();
  expect(screen.queryByText("Live")).toBeNull();
});
