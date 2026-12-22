import Stepper from "./Stepper";

// "No limit" switch plus a stepper that appears while a limit is set.
export default function LimitControl({ field, value, onChange, id, labelledBy, describedBy }) {
  const step = field.step ?? 100;
  const unlimited = value === null || value === undefined;
  return (
    <span
      role="group"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : (field.ariaLabel ?? field.title)}
      aria-describedby={describedBy}
      style={{ display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}
    >
      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={unlimited}
          aria-label={`${field.ariaLabel ?? field.title}: No limit`}
          onChange={(e) => onChange(e.target.checked ? null : step)}
        />
        No limit
      </label>
      {!unlimited && (
        <Stepper
          id={id}
          label={field.ariaLabel ?? field.title}
          labelledBy={field.ariaLabel ? undefined : labelledBy}
          value={Number(value)}
          min={Math.min(step, Number(value))}
          max={field.maximum ?? Infinity}
          step={step}
          onChange={onChange}
        />
      )}
    </span>
  );
}
