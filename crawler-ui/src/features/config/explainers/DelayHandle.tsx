import { useRef, type PointerEvent } from "react";
import { clampRange } from "../rangeModel";
import styles from "./BackoffChart.module.css";
import { CHART_LEFT, CHART_RIGHT, PANEL_HEIGHT, yOf } from "./chartScale";
import { fetchMessages as copy } from "./fetchMessages";

export const MAX_DELAY = 10;
// Dividing by the steps in a second, not multiplying by 0.1, keeps 0.30000000000000004 out.
const STEPS_PER_SECOND = 10;
const STEP = 1 / STEPS_PER_SECOND;

const KEY_STEPS: Partial<Record<string, number>> = {
  ArrowUp: STEP,
  ArrowRight: STEP,
  ArrowDown: -STEP,
  ArrowLeft: -STEP,
  PageUp: 1,
  PageDown: -1,
  Home: -MAX_DELAY,
  End: MAX_DELAY,
};

export interface DelayHandleProps {
  value: number;
  /** Where the panel's axis ends. */
  max: number;
  onChange: (seconds: number) => void;
}

/**
 * The minimum delay as a dashed line with a handle, which is a slider: drag it, or use the arrow
 * keys. A drag is relative to where it started: the chart can move on the page while the value
 * changes (the card above re-wraps), and an absolute position would then chase the handle.
 */
export function DelayHandle({ value, max, onChange }: DelayHandleProps) {
  const drag = useRef<{ clientY: number; value: number } | null>(null);
  const y = yOf(value, max);
  const moveTo = (seconds: number) => {
    onChange(Math.round(clampRange(seconds, 0, MAX_DELAY) * STEPS_PER_SECOND) / STEPS_PER_SECOND);
  };
  const follow = (event: PointerEvent<SVGCircleElement>) => {
    const pixelsPerUnit = event.currentTarget.ownerSVGElement?.getScreenCTM()?.d;
    if (!drag.current || !pixelsPerUnit) return;
    const raised = (drag.current.clientY - event.clientY) / pixelsPerUnit;
    moveTo(drag.current.value + raised * (max / PANEL_HEIGHT));
  };
  const stop = () => {
    drag.current = null;
  };
  return (
    <g>
      <line aria-hidden="true" x1={CHART_LEFT} x2={CHART_RIGHT} y1={y} y2={y} className={styles.delay} />
      <circle
        cx={CHART_RIGHT}
        cy={y}
        r="8"
        role="slider"
        tabIndex={0}
        aria-label={copy.delay}
        aria-valuemin={0}
        aria-valuemax={MAX_DELAY}
        aria-valuenow={value}
        aria-valuetext={copy.seconds(value)}
        className={styles.handle}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { clientY: event.clientY, value };
        }}
        onPointerMove={follow}
        onPointerUp={stop}
        onPointerCancel={stop}
        onKeyDown={(event) => {
          const step = KEY_STEPS[event.key];
          if (step === undefined) return;
          event.preventDefault();
          moveTo(value + step);
        }}
      />
    </g>
  );
}
