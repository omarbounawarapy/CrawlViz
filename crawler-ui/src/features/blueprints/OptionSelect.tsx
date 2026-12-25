import { Select, type SelectProps } from "../../shared/ui";

export interface OptionSelectProps extends Omit<SelectProps, "onChange" | "children"> {
  options: readonly string[];
  onChange: (option: string) => void;
}

/** A choice among values that are shown as they are stored. */
export function OptionSelect({ options, onChange, ...select }: OptionSelectProps) {
  return (
    <Select
      {...select}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </Select>
  );
}
