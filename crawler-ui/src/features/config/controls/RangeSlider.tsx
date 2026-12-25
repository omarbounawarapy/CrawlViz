import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { clampPair, roundStep, type Pair, type Scale } from "../rangeModel";
import type { ControlNames } from "./controlProps";
import styles from "./RangeSlider.module.css";

type End = keyof Pair;

const STEPS_PER_PAGE = 10;
const DEFAULT_STEP = 0.01;

export interface RangeSliderProps extends Omit<ControlNames, "id" | "name">, Pair, Partial<Scale> {
  onChange: (low: number, high: number) => void;
  /** A value as it is shown and read out. */
  format?: (value: number) => string;
  lowLabel: string;
  highLabel: string;
  invalid?: boolean;
}

/** Where a key takes the value, or undefined for a key that does nothing. */
function keyTarget(key: string, value: number, { min, max, step }: Scale): number | undefined {
  const targets: Partial<Record<string, number>> = {
    ArrowLeft: value - step,
    ArrowDown: value - step,
    ArrowRight: value + step,
    ArrowUp: value + step,
    PageDown: value - step * STEPS_PER_PAGE,
    PageUp: value + step * STEPS_PER_PAGE,
    Home: min,
    End: max,
  };
  return targets[key];
}

/** The pointer handlers of the track: a press takes the thumb it is on, or the nearest one. */
function useDrag(pair: Pair, { min, max }: Scale, move: (end: End, value: number) => void) {
  const dragged = useRef<End | null>(null);
  const valueAt = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const share = width ? (event.clientX - left) / width : 0;
    return min + share * (max - min);
  };
  const stop = () => {
    dragged.current = null;
  };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button > 0) return;
      const value = valueAt(event);
      const nearest = Math.abs(value - pair.low) <= Math.abs(value - pair.high) ? "low" : "high";
      const held = (event.target as HTMLElement).dataset.thumb as End | undefined;
      dragged.current = held ?? nearest;
      event.currentTarget.setPointerCapture(event.pointerId);
      move(dragged.current, value);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (dragged.current) move(dragged.current, valueAt(event));
    },
    onPointerUp: stop,
    onPointerCancel: stop,
  };
}

/**
 * One track with two thumbs, each a slider named by its end, in a group named by the row's
 * label. The thumbs can never cross, so the schema's "low below high" cannot be broken here.
 */
export default function RangeSlider({
  low,
  high,
  min = 0,
  max = 1,
  step = DEFAULT_STEP,
  onChange,
  format = String,
  lowLabel,
  highLabel,
  invalid = false,
  labelledBy,
  describedBy,
}: RangeSliderProps) {
  const scale = { min, max, step };
  const share = (value: number) => ((value - min) / (max - min)) * 100;
  const percent = (value: number) => `${String(share(value))}%`;

  const move = (end: End, value: number) => {
    const next = clampPair({ low, high }, end, value, scale);
    if (next.low !== low || next.high !== high) onChange(next.low, next.high);
  };
  const drag = useDrag({ low, high }, scale, move);

  const thumbs = [
    { end: "low", value: low, from: min, to: roundStep(high - step), label: lowLabel },
    { end: "high", value: high, from: roundStep(low + step), to: max, label: highLabel },
  ] as const;
  const fill: CSSProperties = { insetInlineStart: percent(low), inlineSize: `${String(share(high) - share(low))}%` };

  return (
    <div role="group" aria-labelledby={labelledBy} className={styles.range}>
      <div className={styles.track} {...drag}>
        <div className={styles.rail} />
        <div className={styles.fill} style={fill} />
        {thumbs.map(({ end, value, from, to, label }) => (
          <div
            key={end}
            role="slider"
            tabIndex={0}
            data-thumb={end}
            data-invalid={invalid || undefined}
            aria-label={label}
            aria-describedby={describedBy}
            aria-valuemin={from}
            aria-valuemax={to}
            aria-valuenow={value}
            aria-valuetext={format(value)}
            aria-orientation="horizontal"
            onKeyDown={(event: KeyboardEvent) => {
              const target = keyTarget(event.key, value, scale);
              if (target === undefined) return;
              event.preventDefault();
              move(end, target);
            }}
            className={styles.thumb}
            style={{ insetInlineStart: percent(value) }}
          />
        ))}
      </div>
      <div className={styles.values}>
        {thumbs.map(({ end, value, label }) => (
          <span key={end}>
            {label} {format(value)}
          </span>
        ))}
      </div>
    </div>
  );
}
