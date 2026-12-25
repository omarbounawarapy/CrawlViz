import { NumberField, type NumberFieldProps } from "../../shared/ui";
import type { NumberText } from "./blueprintForm";

function numberOf(text: NumberText): number | null {
  const number = text === "" ? NaN : Number(text);
  return Number.isFinite(number) ? number : null;
}

export interface FormNumberFieldProps extends Omit<NumberFieldProps, "value" | "onChange" | "integer" | "nullable"> {
  value: NumberText;
  onChange: (text: string) => void;
}

/**
 * A whole-number box for a blueprint form, which keeps every value as text. An empty box
 * stays "" so the form's own validation says what is missing, rather than the box holding
 * the old number back.
 */
export function FormNumberField({ value, onChange, ...rest }: FormNumberFieldProps) {
  return (
    <NumberField
      {...rest}
      integer
      nullable
      value={numberOf(value)}
      onChange={(number) => {
        onChange(number === null ? "" : String(number));
      }}
    />
  );
}
