import { useRef } from "react";
import { getTheme } from "../../theme";
import { nextChoice } from "../common";

const theme = getTheme();
const { text } = theme.colors;

// Two named choices of a boolean (or any value), shown side by side.
export default function Segmented({ field, value, onChange, id, labelledBy, describedBy }) {
  const options = field.options ?? [];
  const refs = useRef([]);
  // With nothing checked, the first choice keeps the tab stop, so the group stays reachable.
  const anyOn = options.some((o) => o.value === value);
  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : field.title}
      aria-describedby={describedBy}
      style={{
        display: "inline-flex",
        flexWrap: "wrap",
        border: `1px solid ${theme.colors.control}`,
        borderRadius: theme.radii.sm,
        overflow: "hidden",
      }}
    >
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (!anyOn && i === 0) ? 0 : -1}
            ref={(el) => {
              refs.current[i] = el;
            }}
            onKeyDown={(e) => {
              const n = nextChoice(e, i, options.length);
              if (n === null) return;
              onChange(options[n].value);
              refs.current[n]?.focus();
            }}
            onClick={() => onChange(o.value)}
            style={{
              minHeight: 32,
              padding: "0 14px",
              fontSize: 13,
              fontWeight: on ? 700 : 500,
              border: "none",
              background: on ? text.primary : "transparent",
              color: on ? theme.colors.background.panel : text.secondary,
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
