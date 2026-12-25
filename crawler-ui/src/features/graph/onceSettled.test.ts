import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onceSettled } from "./onceSettled";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("runs once after a lull", () => {
  const action = vi.fn();
  const { ask } = onceSettled(action, 1000);
  ask(100);
  vi.advanceTimersByTime(60);
  ask(100);
  vi.advanceTimersByTime(60);
  expect(action).not.toHaveBeenCalled();
  vi.advanceTimersByTime(40);
  expect(action).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5000);
  expect(action).toHaveBeenCalledTimes(1);
});

it("does not wait for a lull that never comes", () => {
  const action = vi.fn();
  const { ask } = onceSettled(action, 1000);
  for (let frame = 0; frame < 200; frame++) {
    ask(100);
    vi.advanceTimersByTime(16);
  }
  expect(action).toHaveBeenCalledTimes(3);
});

it("does not run once it is cancelled", () => {
  const action = vi.fn();
  const { ask, cancel } = onceSettled(action, 1000);
  ask(100);
  cancel();
  vi.advanceTimersByTime(5000);
  expect(action).not.toHaveBeenCalled();
});
