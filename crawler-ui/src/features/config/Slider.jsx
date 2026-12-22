import NumberInput from "./NumberInput";

// A 0-1 fraction is shown and typed as a percentage; the stored value stays 0-1.
export default function Slider({ field, value, onChange, id, invalid, describedBy }) {
  const min = field.minimum ?? 0;
  const max = field.maximum ?? 1;
  const fraction = min === 0 && max === 1 && !field.unit;
  if (fraction) {
    const isEmpty = value === "" || value === null || value === undefined;
    const pct = isEmpty ? 0 : Math.round(Number(value) * 100);
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap", maxWidth: "100%" }}>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          aria-label={`${field.title} (percent)`}
          aria-describedby={describedBy}
          aria-valuetext={`${pct} percent`}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          style={{ width: "min(150px, 100%)" }}
        />
        <NumberInput
          field={{ ...field, type: "integer", minimum: 0, maximum: 100, unit: "%", step: 1 }}
          value={isEmpty ? "" : pct}
          id={id}
          invalid={invalid}
          describedBy={describedBy}
          onChange={(v) => onChange(v === "" ? "" : Number(v) / 100)}
        />
      </span>
    );
  }
  const step = field.step ?? (field.type === "integer" || max > 10 ? 1 : 0.01);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap", maxWidth: "100%" }}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number(value ?? min)}
        aria-label={field.title}
        aria-describedby={describedBy}
        aria-valuetext={field.unit ? `${Number(value ?? min)} ${field.unit}` : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "min(150px, 100%)" }}
      />
      <NumberInput
        field={field}
        value={value}
        onChange={onChange}
        id={id}
        invalid={invalid}
        describedBy={describedBy}
      />
    </span>
  );
}
