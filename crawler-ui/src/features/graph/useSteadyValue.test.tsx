import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSteadyValue } from "./useSteadyValue";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

it("keeps up with a value that never rests, a step at a time, and ends on the last one", () => {
  const { result, rerender } = renderHook(({ value }) => useSteadyValue(value, 400), { initialProps: { value: 0 } });
  pass(1000);
  const seen = new Set<number>();
  for (let value = 1; value <= 100; value++) {
    rerender({ value });
    pass(16);
    seen.add(result.current);
  }
  // 1.6 seconds of updates at every frame.
  expect(seen.size).toBeGreaterThanOrEqual(4);
  expect(seen.size).toBeLessThanOrEqual(6);
  pass(400);
  expect(result.current).toBe(100);
});

it("shows a change after a quiet spell at once", () => {
  const { result, rerender } = renderHook(({ value }) => useSteadyValue(value, 400), { initialProps: { value: "a" } });
  pass(1000);
  rerender({ value: "b" });
  pass(0);
  expect(result.current).toBe("b");
});
