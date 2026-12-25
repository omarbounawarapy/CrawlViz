import type { ComponentType } from "react";
import { Select, TextArea, TextInput } from "../../../shared/ui";
import { controlMessages as copy } from "../messages";
import { isValues } from "../settingsValues";
import type { ControlProps } from "./controlProps";
import styles from "./FieldControl.module.css";
import { fieldOptions } from "./fieldOptions";
import KeyValueEditor, { type Entries } from "./KeyValueEditor";
import LimitControl from "./LimitControl";
import NumberInput from "./NumberInput";
import Segmented from "./Segmented";
import Slider from "./Slider";
import Stepper from "./Stepper";

const LONG_TEXT_ROWS = 6;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const entries = (value: unknown) => (isValues(value) ? (value as Entries) : {});

function Toggle({ value, onChange, id, name, labelledBy, describedBy }: ControlProps) {
  // The row's label names the box; "On" and "Off" repeat its state for the eye only.
  return (
    <span className={styles.toggle}>
      <input
        id={id}
        type="checkbox"
        checked={Boolean(value)}
        aria-label={name}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
      />
      <span aria-hidden="true">{value ? copy.on : copy.off}</span>
    </span>
  );
}

function StepperControl({ field, value, onChange, id, name, labelledBy, describedBy }: ControlProps) {
  const { minimum = 0, maximum, step, unit, title } = field;
  return (
    <Stepper
      {...{ id, labelledBy, describedBy, onChange }}
      label={name ?? title}
      value={Number(value ?? minimum)}
      min={minimum}
      max={maximum}
      step={step}
      unit={unit}
    />
  );
}

/** A stored value that is no longer offered stays in the list, so opening the page never changes it. */
function Choice({ field, value, onChange, id, name, describedBy }: ControlProps) {
  const offered = fieldOptions(field).map((option) => option.label);
  const chosen = text(value);
  const options = chosen && !offered.includes(chosen) ? [...offered, chosen] : offered;
  return (
    <Select
      id={id}
      value={chosen}
      aria-label={name}
      aria-describedby={describedBy}
      className={styles.select}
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

const textProps = ({ value, onChange, id, name, invalid, describedBy }: ControlProps) => ({
  id,
  value: text(value),
  invalid,
  "aria-label": name,
  "aria-describedby": describedBy,
  onChange: (event: { target: { value: string } }) => {
    onChange(event.target.value);
  },
});

const Text = (props: ControlProps) => <TextInput {...textProps(props)} className={styles.text} />;

const LongText = (props: ControlProps) => (
  <TextArea {...textProps(props)} rows={LONG_TEXT_ROWS} className={styles["long-text"]} />
);

const mapProps = ({ value, saved, onChange, id, labelledBy, describedBy }: ControlProps) => ({
  ...{ id, labelledBy, describedBy, onChange },
  value: entries(value),
  saved: entries(saved),
});

const Headers = (props: ControlProps) => <KeyValueEditor {...mapProps(props)} {...copy.headerWords} />;

const NamedTexts = (props: ControlProps) => <KeyValueEditor {...mapProps(props)} {...copy.mapWords} names="fixed" />;

const Weights = (props: ControlProps) => (
  <KeyValueEditor {...mapProps(props)} {...copy.weightWords} names="known" numeric />
);

/** The control of each `ui_widget` of the schema; a number box for the rest. */
const CONTROLS: Partial<Record<string, ComponentType<ControlProps>>> = {
  slider: Slider,
  stepper: StepperControl,
  limit: LimitControl,
  segmented: Segmented,
  toggle: Toggle,
  select: Choice,
  headers: Headers,
  stringmap: NamedTexts,
  weights: Weights,
  textarea: LongText,
  text: Text,
};

/** The control of one setting, chosen by the schema's widget. */
export default function FieldControl(props: ControlProps) {
  const Control = CONTROLS[props.field.widget] ?? NumberInput;
  return <Control {...props} />;
}
