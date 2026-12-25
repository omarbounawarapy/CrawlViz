import { useEffect, useRef, type KeyboardEvent } from "react";
import { controlMessages as copy } from "../messages";
import { clampRange } from "../rangeModel";
import type { ControlNames } from "./controlProps";
import styles from "./Stepper.module.css";
import { useHoldToRepeat } from "./useHoldToRepeat";

type Direction = 1 | -1;

const KEY_DIRECTIONS: Partial<Record<string, Direction>> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
};

export interface StepperProps extends Omit<ControlNames, "name"> {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  /** Names the buttons, and the value where no visible label does. */
  label: string;
  unit?: string;
}

/** `- n +` that repeats while a button is held; the value can only land inside [min, max]. */
export default function Stepper({
  value,
  min = 0,
  max = Infinity,
  step = 1,
  onChange,
  label,
  labelledBy,
  describedBy,
  unit,
  id,
}: StepperProps) {
  // A held button steps from the last value it asked for, also before that one is drawn.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const goTo = (target: number) => {
    const next = clampRange(target, min, max);
    if (next === latest.current) return;
    latest.current = next;
    onChange(next);
  };
  const bump = (direction: Direction) => {
    goTo(latest.current + direction * step);
  };
  const holding = useHoldToRepeat(bump);

  const onKeyDown = (event: KeyboardEvent) => {
    const direction = KEY_DIRECTIONS[event.key];
    const edge = { Home: min, End: max }[event.key];
    if (direction) bump(direction);
    else if (edge !== undefined && Number.isFinite(edge)) goTo(edge);
    else return;
    event.preventDefault();
  };

  return (
    <span className={styles.stepper}>
      <button
        type="button"
        aria-label={copy.decrease(label)}
        disabled={value <= min}
        className={styles.button}
        {...holding(-1)}
      >
        −
      </button>
      <span
        id={id}
        role="spinbutton"
        tabIndex={0}
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        aria-describedby={describedBy}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={Number.isFinite(max) ? max : undefined}
        aria-valuetext={unit ? copy.withUnit(value, unit) : undefined}
        onKeyDown={onKeyDown}
        className={styles.value}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={copy.increase(label)}
        disabled={value >= max}
        className={styles.button}
        {...holding(1)}
      >
        +
      </button>
      {unit ? <span className={styles.unit}>{unit}</span> : null}
    </span>
  );
}
