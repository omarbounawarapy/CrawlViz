import { NumberField } from "../../../shared/ui";
import type { ControlProps } from "./controlProps";

const isEmpty = (value: unknown) => value === "" || value === null || value === undefined;

/**
 * A number box. An empty one reports "" for a setting that must have a value, so the page's own
 * check says "Required"; the box never holds the old number back.
 */
export default function NumberInput({ field, value, onChange, id, name, invalid, describedBy }: ControlProps) {
  return (
    <NumberField
      id={id}
      value={isEmpty(value) ? null : Number(value)}
      onChange={(next) => {
        onChange(next === null && !field.nullable ? "" : next);
      }}
      nullable
      unit={field.unit}
      invalid={invalid}
      aria-label={name}
      integer={field.type === "integer"}
      aria-describedby={describedBy}
    />
  );
}
