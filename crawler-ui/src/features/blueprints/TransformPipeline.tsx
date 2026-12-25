import { Button, TextInput } from "../../shared/ui";
import type { TransformRow } from "./blueprintForm";
import { TRANSFORMS, settingOf } from "./blueprintFormat";
import { withoutRow, withRow } from "./formField";
import { extractionMessages as copy } from "./messages";
import { OptionSelect } from "./OptionSelect";
import styles from "./TransformPipeline.module.css";

interface TransformFieldsProps {
  transform: TransformRow;
  number: number;
  onChange: (transform: TransformRow) => void;
  onRemove: () => void;
}

function TransformFields({ transform, number, onChange, onRemove }: TransformFieldsProps) {
  const setting = settingOf(transform.type);
  return (
    <div role="group" aria-label={copy.transform(number)} className={styles.transform}>
      <label className={styles.type}>
        {copy.transform(number)}
        <OptionSelect
          value={transform.type}
          options={TRANSFORMS}
          onChange={(type) => {
            onChange({ type, paramValue: settingOf(type)?.initial ?? "" });
          }}
        />
      </label>
      {setting ? (
        <label className={styles.setting}>
          {setting.label}
          <TextInput
            type={setting.inputType}
            value={transform.paramValue}
            onChange={(event) => {
              onChange({ ...transform, paramValue: event.target.value });
            }}
          />
        </label>
      ) : (
        <span className={styles.none}>{copy.noSetting}</span>
      )}
      <Button variant="quiet" aria-label={copy.removeTransform(number)} onClick={onRemove}>
        {copy.remove}
      </Button>
    </div>
  );
}

export interface TransformPipelineProps {
  /** Names the group, for the field's label. */
  id?: string;
  transforms: TransformRow[];
  onChange: (transforms: TransformRow[]) => void;
}

/** The changes made to each extracted value, in order. */
export function TransformPipeline({ id, transforms, onChange }: TransformPipelineProps) {
  return (
    <div id={id} className={styles.pipeline}>
      {transforms.map((transform, index) => (
        <TransformFields
          key={index}
          transform={transform}
          number={index + 1}
          onChange={(changed) => {
            onChange(withRow(transforms, index, changed));
          }}
          onRemove={() => {
            onChange(withoutRow(transforms, index));
          }}
        />
      ))}
      <Button
        onClick={() => {
          onChange([...transforms, { type: "strip", paramValue: "" }]);
        }}
      >
        {copy.addTransform}
      </Button>
    </div>
  );
}
