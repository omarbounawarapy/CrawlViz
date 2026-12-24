import { useState } from "react";
import { getTheme } from "../../theme";
import { TextInput } from "../common";
import { Button } from "../../shared/ui";

const theme = getTheme();
const { text } = theme.colors;

// Add/remove rows of name -> value; `numeric` coerces values to numbers.
export default function KeyValueEditor({
  value,
  onChange,
  numeric,
  keyLabel,
  valueLabel,
  id,
  labelledBy,
  describedBy,
}) {
  const entries = Object.entries(value ?? {});
  const [draftKey, setDraftKey] = useState("");
  const [draftVal, setDraftVal] = useState("");
  const set = (k, v) => onChange({ ...(value ?? {}), [k]: numeric ? Number(v) : v });
  const rename = (oldK, newK) => {
    if (!newK || newK === oldK) return;
    const next = {};
    entries.forEach(([k, v]) => {
      next[k === oldK ? newK : k] = v;
    });
    onChange(next);
  };
  const remove = (k) => {
    const next = { ...(value ?? {}) };
    delete next[k];
    onChange(next);
  };
  const add = () => {
    const k = draftKey.trim();
    if (!k || (numeric && Number.isNaN(Number(draftVal)))) return;
    set(k, draftVal);
    setDraftKey("");
    setDraftVal("");
  };
  const sum = numeric ? entries.reduce((a, [, v]) => a + Number(v || 0), 0) : null;
  return (
    <div
      id={id}
      role="group"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        alignItems: "flex-end",
        textAlign: "left",
        maxWidth: "100%",
      }}
    >
      {entries.map(([k, v]) => (
        <div key={k} style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end" }}>
          <TextInput
            aria-label={`${keyLabel} ${k}`}
            defaultValue={k}
            style={{ width: "min(170px, 100%)" }}
            onBlur={(e) => rename(k, e.target.value.trim())}
          />
          <TextInput
            aria-label={`${valueLabel} for ${k}`}
            value={v}
            type={numeric ? "number" : "text"}
            step={numeric ? "any" : undefined}
            style={{ width: numeric ? 90 : "min(220px, 100%)" }}
            onChange={(e) => set(k, e.target.value)}
          />
          <Button variant="quiet" aria-label={`Remove ${k}`} onClick={() => remove(k)}>
            Remove
          </Button>
        </div>
      ))}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "flex-end", alignItems: "flex-end" }}>
        {/* Visible labels: a placeholder alone disappears as soon as you type (WCAG 3.3.2). */}
        <label style={{ display: "flex", flexDirection: "column", fontSize: 12, color: text.secondary }}>
          New {keyLabel.toLowerCase()}
          <TextInput
            value={draftKey}
            style={{ width: "min(170px, 100%)" }}
            onChange={(e) => setDraftKey(e.target.value)}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 12, color: text.secondary }}>
          {valueLabel}
          <TextInput
            value={draftVal}
            type={numeric ? "number" : "text"}
            step={numeric ? "any" : undefined}
            style={{ width: numeric ? 90 : "min(220px, 100%)" }}
            onChange={(e) => setDraftVal(e.target.value)}
          />
        </label>
        <Button onClick={add} aria-label={`Add ${keyLabel.toLowerCase()}`}>
          Add
        </Button>
      </div>
      {numeric && <span style={{ fontSize: 13, color: text.muted }}>Sum {Math.round(sum * 1000) / 1000}</span>}
    </div>
  );
}
