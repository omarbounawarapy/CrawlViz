import { useRef } from "react";
import { nextChoice } from "../../common";
import type { ControlProps } from "./controlProps";
import { fieldOptions } from "./fieldOptions";
import styles from "./Segmented.module.css";

/** A few named values side by side, one of them chosen. */
export default function Segmented({ field, value, onChange, id, name, labelledBy, describedBy }: ControlProps) {
  const options = fieldOptions(field);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const chosen = options.findIndex((option) => option.value === value);
  // With nothing chosen, the first choice keeps the tab stop, so the group stays reachable.
  const tabStop = Math.max(chosen, 0);
  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : (name ?? field.title)}
      aria-describedby={describedBy}
      className={styles.choices}
    >
      {options.map((option, index) => (
        <button
          key={option.label}
          type="button"
          role="radio"
          aria-checked={index === chosen}
          tabIndex={index === tabStop ? 0 : -1}
          ref={(button) => {
            buttons.current[index] = button;
          }}
          onKeyDown={(event) => {
            const next = nextChoice(event, index, options.length);
            if (next === null) return;
            onChange(options[next]?.value);
            buttons.current[next]?.focus();
          }}
          onClick={() => {
            onChange(option.value);
          }}
          className={styles.choice}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
