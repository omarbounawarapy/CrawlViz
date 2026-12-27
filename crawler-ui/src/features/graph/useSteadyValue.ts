import { useEffect, useRef, useState } from "react";

/**
 * `value`, renewed at most once every `intervalMs`: at once after a quiet spell, and always with the
 * latest value in the end. Unlike a deferred value or a debounce, it keeps moving however fast the
 * value changes.
 */
export function useSteadyValue<Value>(value: Value, intervalMs: number): Value {
  const [steady, setSteady] = useState(value);
  const renewedAt = useRef(-Infinity);
  useEffect(() => {
    const wait = Math.max(0, renewedAt.current + intervalMs - performance.now());
    const timer = setTimeout(() => {
      renewedAt.current = performance.now();
      setSteady(value);
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [value, intervalMs]);
  return steady;
}
