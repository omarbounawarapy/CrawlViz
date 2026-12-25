import { controlMessages as copy } from "../messages";
import type { ControlProps } from "./controlProps";
import styles from "./LimitControl.module.css";
import Stepper from "./Stepper";

const DEFAULT_STEP = 100;

/** A "No limit" switch, and a stepper while a limit is set. */
export default function LimitControl({ field, value, onChange, id, name, labelledBy, describedBy }: ControlProps) {
  const step = field.step ?? DEFAULT_STEP;
  const label = name ?? field.title;
  const isUnlimited = value === null || value === undefined;
  return (
    <span
      role="group"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      aria-describedby={describedBy}
      className={styles.limit}
    >
      <label className={styles.switch}>
        <input
          type="checkbox"
          checked={isUnlimited}
          aria-label={copy.noLimitFor(label)}
          onChange={(event) => {
            onChange(event.target.checked ? null : step);
          }}
        />
        {copy.noLimit}
      </label>
      {isUnlimited ? null : (
        <Stepper
          id={id}
          label={label}
          labelledBy={labelledBy}
          value={Number(value)}
          min={Math.min(step, Number(value))}
          max={field.maximum}
          step={step}
          onChange={onChange}
        />
      )}
    </span>
  );
}
