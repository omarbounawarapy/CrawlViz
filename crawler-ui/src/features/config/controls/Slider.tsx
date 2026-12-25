import { controlMessages as copy } from "../messages";
import type { SettingField } from "../settingsFields";
import type { ControlProps } from "./controlProps";
import NumberInput from "./NumberInput";
import styles from "./Slider.module.css";

const PERCENT = 100;
const FINE_STEP = 0.01;
/** Above this maximum a slider moves by whole numbers. */
const FINE_MAX = 10;

const stepOf = ({ step, type }: SettingField, max: number) =>
  step ?? (type === "integer" || max > FINE_MAX ? 1 : FINE_STEP);

/** A slider and a number box for one value. */
function ValueSlider({ min, max, step, label, valueText, ...control }: ControlProps & SliderScale) {
  const { value, onChange, describedBy } = control;
  return (
    <span className={styles.slider}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Number(value ?? min)}
        aria-label={label}
        aria-describedby={describedBy}
        aria-valuetext={valueText}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        className={styles.track}
      />
      <NumberInput {...control} />
    </span>
  );
}

interface SliderScale {
  min: number;
  max: number;
  step: number;
  label: string;
  /** The value as it is read out. */
  valueText?: string;
}

/** A 0-1 fraction, shown and typed as a percentage; the stored value stays 0-1. */
function FractionSlider({ field, value, onChange, ...control }: ControlProps) {
  const percent = value === "" || value === null || value === undefined ? "" : Math.round(Number(value) * PERCENT);
  return (
    <ValueSlider
      {...control}
      field={{ ...field, type: "integer", nullable: false, unit: "%" }}
      value={percent}
      min={0}
      max={PERCENT}
      step={1}
      label={copy.inPercent(control.name ?? field.title)}
      valueText={copy.percentSpoken(Number(percent))}
      onChange={(next) => {
        onChange(next === "" ? "" : Number(next) / PERCENT);
      }}
    />
  );
}

export default function Slider(props: ControlProps) {
  const { field, value, name } = props;
  const min = field.minimum ?? 0;
  const max = field.maximum ?? 1;
  if (min === 0 && max === 1 && !field.unit) return <FractionSlider {...props} />;
  return (
    <ValueSlider
      {...props}
      min={min}
      max={max}
      step={stepOf(field, max)}
      label={name ?? field.title}
      valueText={field.unit ? copy.withUnit(Number(value ?? min), field.unit) : undefined}
    />
  );
}
