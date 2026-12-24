import { getTheme } from "../../theme";
import { Select, TextInput } from "../../shared/ui";
import Stepper from "./Stepper";
import NumberInput from "./NumberInput";
import Slider from "./Slider";
import LimitControl from "./LimitControl";
import Segmented from "./Segmented";
import KeyValueEditor from "./KeyValueEditor";

const theme = getTheme();
const { text } = theme.colors;

function Toggle({ value, onChange, id, labelledBy, describedBy }) {
  // The row's label names the box; "On"/"Off" repeats its checked state for the eye only.
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
      <input
        id={id}
        type="checkbox"
        checked={Boolean(value)}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span aria-hidden="true">{value ? "On" : "Off"}</span>
    </span>
  );
}

/**
 * One control chosen by the schema's ui_widget. `labelledBy` and `describedBy` are ids from
 * the row: native inputs are also named by the row's <label for>, the composite widgets
 * (radiogroup, spinbutton, key/value group) are named by aria-labelledby.
 */
export default function FieldControl({ field, value, onChange, id, error, labelledBy, describedBy }) {
  const invalid = Boolean(error);
  // In a table cell there is no row label: the field's ariaLabel names it instead.
  const lb = field.ariaLabel ? undefined : labelledBy;
  const shared = { describedBy };
  switch (field.widget) {
    case "slider":
      return <Slider field={field} value={value} onChange={onChange} id={id} invalid={invalid} {...shared} />;
    case "stepper":
      return (
        <Stepper
          id={id}
          label={field.ariaLabel ?? field.title}
          labelledBy={lb}
          value={Number(value ?? field.minimum ?? 0)}
          min={field.minimum ?? 0}
          max={field.maximum ?? Infinity}
          step={field.step ?? 1}
          unit={field.unit}
          onChange={onChange}
          {...shared}
        />
      );
    case "limit":
      return <LimitControl field={field} value={value} onChange={onChange} id={id} labelledBy={lb} {...shared} />;
    case "segmented":
      return <Segmented field={field} value={value} onChange={onChange} id={id} labelledBy={lb} {...shared} />;
    case "toggle":
      return <Toggle value={value} onChange={onChange} id={id} labelledBy={lb} {...shared} />;
    case "select":
      return (
        <Select
          id={id}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={describedBy}
          aria-label={field.ariaLabel}
          style={{ width: "min(200px, 100%)" }}
        >
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
          {value && !(field.options ?? []).includes(value) && <option value={value}>{value}</option>}
        </Select>
      );
    case "headers":
      return (
        <KeyValueEditor
          id={id}
          value={value}
          onChange={onChange}
          keyLabel="Header"
          valueLabel="Value"
          labelledBy={lb}
          {...shared}
        />
      );
    case "stringmap":
      return (
        <KeyValueEditor
          id={id}
          value={value}
          onChange={onChange}
          keyLabel="Name"
          valueLabel="Value"
          labelledBy={lb}
          {...shared}
        />
      );
    case "textarea":
      return (
        <textarea
          id={id}
          value={value ?? ""}
          rows={6}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          aria-label={field.ariaLabel}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: 420,
            maxWidth: "100%",
            font: "inherit",
            fontSize: 13,
            padding: 8,
            border: `1px solid ${invalid ? theme.colors.accent.red : theme.colors.control}`,
            borderRadius: 4,
            background: "transparent",
            color: text.primary,
            resize: "vertical",
          }}
        />
      );
    case "weights":
      return (
        <KeyValueEditor
          id={id}
          value={value}
          onChange={onChange}
          numeric
          keyLabel="Feature"
          valueLabel="Weight"
          labelledBy={lb}
          {...shared}
        />
      );
    case "text":
      return (
        <TextInput
          id={id}
          value={value ?? ""}
          invalid={invalid}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          aria-label={field.ariaLabel}
          style={{ width: "min(320px, 100%)" }}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <NumberInput
          field={field}
          value={value}
          onChange={onChange}
          id={id}
          invalid={invalid}
          describedBy={describedBy}
        />
      );
  }
}
