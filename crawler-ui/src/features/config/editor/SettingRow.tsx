import { useId, type ReactNode } from "react";
import { Button, Explain, classNames } from "../../../shared/ui";
import type { ControlNames } from "../controls/controlProps";
import FieldControl from "../controls/FieldControl";
import { editorMessages as copy } from "../messages";
import type { SettingField } from "../settingsFields";
import { sameValue } from "../settingsValues";
import { Badge } from "./Badge";
import styles from "./SettingRow.module.css";
import { ValueSource, type ValueSourceProps } from "./ValueSource";

// Widgets that are not a native form control: the row's label names them with aria-labelledby,
// since <label for> can only point at an input, select or textarea.
const NON_NATIVE = new Set(["segmented", "stepper", "headers", "stringmap", "weights", "limit"]);

export interface SettingRowProps extends ValueSourceProps {
  field: SettingField;
  onChange: (value: unknown) => void;
  /** Puts the built-in default back; by default a change to it. */
  onReset?: () => void;
  error?: string | null;
  /** False while another setting makes this one do nothing. */
  active?: boolean;
  /** What else decides the value, such as the blueprint. */
  note?: string;
  /** A control in place of the one the schema asks for. */
  control?: (names: ControlNames) => ReactNode;
}

type AboutProps = Pick<SettingRowProps, "field" | "note"> & { id: string; active: boolean };

/** What a setting does. One that does nothing says why, in full contrast (WCAG 1.4.3). */
function About({ id, field, note, active }: AboutProps) {
  return (
    <div id={id}>
      {active ? null : <p className={classNames(styles.about, styles.status)}>{copy.notUsed}</p>}
      {note ? <p className={classNames(styles.about, styles.status)}>{note}</p> : null}
      {field.description ? (
        <p className={styles.about}>
          <Explain text={field.description} />
        </p>
      ) : null}
      {field.effect ? (
        <p className={classNames(styles.about, styles.effect)}>
          <span className={styles["effect-label"]}>{copy.effect}</span> <Explain text={field.effect} />
        </p>
      ) : null}
    </div>
  );
}

/** One setting: its label, badges, description, error and control. */
export default function SettingRow({
  field,
  value,
  defaultValue,
  saved,
  changedWords,
  onChange,
  onReset,
  error,
  active = true,
  note,
  control,
}: SettingRowProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const aboutId = `${id}-about`;
  const errorId = `${id}-error`;
  const isNative = !control && !NON_NATIVE.has(field.widget);
  const isDescribed = Boolean(field.description || field.effect || note) || !active;
  // The error is read with the control, after its description.
  const describedBy = [isDescribed && aboutId, error && errorId].filter(Boolean).join(" ") || undefined;
  const reset =
    onReset ??
    (() => {
      onChange(defaultValue ?? null);
    });
  return (
    <div className={styles.row}>
      <div className={styles.words}>
        {/* Badges sit beside the label, not in it: a button inside a label would become the label's control. */}
        <div className={styles.name}>
          <label id={labelId} htmlFor={isNative ? id : undefined} className={styles.label}>
            {field.title}
          </label>
          {field.apply === "live" ? <Badge hint={copy.liveHint}>{copy.live}</Badge> : null}
          {field.advanced ? <Badge>{copy.advanced}</Badge> : null}
          <ValueSource {...{ value, saved, defaultValue, changedWords }} />
        </div>
        {isDescribed ? <About id={aboutId} field={field} note={note} active={active} /> : null}
        {error ? (
          <p id={errorId} role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
        {sameValue(value, defaultValue) ? null : (
          <Button variant="quiet" onClick={reset}>
            {copy.reset}
          </Button>
        )}
      </div>
      <div className={styles.control}>
        {control ? (
          control({ labelledBy: labelId, describedBy })
        ) : (
          <FieldControl
            {...{ field, value, saved, onChange, id, describedBy }}
            labelledBy={labelId}
            invalid={Boolean(error)}
          />
        )}
      </div>
    </div>
  );
}
