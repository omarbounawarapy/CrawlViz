import { NumberField } from "../../shared/ui";

// An empty box reports "" for a field that must have a value, so the page's own check says
// "Required"; the box never holds the old number back.
export default function NumberInput({ field, value, onChange, id, invalid, describedBy }) {
  return (
    <NumberField
      id={id}
      value={value === "" || value === undefined ? null : value}
      onChange={(next) => onChange(next === null && !field.nullable ? "" : next)}
      nullable
      unit={field.unit}
      invalid={invalid}
      aria-label={field.ariaLabel}
      integer={field.type === "integer"}
      aria-describedby={describedBy}
    />
  );
}
