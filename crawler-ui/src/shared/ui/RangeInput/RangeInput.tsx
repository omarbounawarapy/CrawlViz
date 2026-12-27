import type { ComponentPropsWithRef } from "react";
import { classNames } from "../classNames";
import styles from "./RangeInput.module.css";

export interface RangeInputProps extends Omit<
  ComponentPropsWithRef<"input">,
  "type" | "value" | "onChange" | "min" | "max" | "step"
> {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  /** The value as it is read out, when the bare number does not say enough. */
  valueText?: string;
}

/** The plate's slider for one number. It needs an `aria-label` or `aria-labelledby`. */
export function RangeInput({ onChange, valueText, className, ...rest }: RangeInputProps) {
  return (
    <input
      {...rest}
      type="range"
      aria-valuetext={valueText}
      onChange={(event) => {
        onChange(event.target.valueAsNumber);
      }}
      className={classNames(styles.range, className)}
    />
  );
}
