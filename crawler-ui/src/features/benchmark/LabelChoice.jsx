import { useRef } from "react";
import { getTheme } from "../../theme";
import { nextChoice } from "../common";

const { text, background } = getTheme().colors;

// 0, 1 or 2 as a radio group (WAI pattern): every arrow key moves the answer, Tab leaves the group.
// Its buttons also carry the single-key answers and the "current item" focus, so no list element needs a handler.
export default function LabelChoice({ id, value, onPick, onFocus, onKeyDown }) {
  const refs = useRef([]);
  const options = [0, 1, 2];
  const anyOn = options.includes(value);
  return (
    <div role="radiogroup" aria-labelledby={`audit-${id}`} style={{ display: "flex", gap: 6, marginTop: 8 }}>
      {options.map((v, i) => {
        const on = value === v;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`Label ${v}`}
            tabIndex={on || (!anyOn && i === 0) ? 0 : -1}
            ref={(el) => {
              refs.current[i] = el;
            }}
            onClick={() => onPick(v)}
            onFocus={onFocus}
            onKeyDown={(e) => {
              const n = nextChoice(e, i, options.length);
              if (n === null) {
                onKeyDown(e);
                return;
              }
              onPick(options[n]);
              refs.current[n]?.focus();
            }}
            style={{
              minWidth: 32,
              minHeight: 28,
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 2,
              background: on ? text.primary : "transparent",
              color: on ? background.panel : text.secondary,
              border: `1px solid ${on ? text.primary : getTheme().colors.control}`,
            }}
          >
            {v}
          </button>
        );
      })}
    </div>
  );
}
