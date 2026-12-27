import { Button, Field, Grid, Group, TextInput } from "../../shared/ui";
import { BLANK_FIELD, type FieldRow } from "./blueprintForm";
import { EXPORT_TYPES, FIELD_TYPES } from "./blueprintFormat";
import { fieldAt, withoutRow, withRow, type StepProps } from "./formField";
import { extractionMessages as copy } from "./messages";
import { OptionSelect } from "./OptionSelect";
import { TransformPipeline } from "./TransformPipeline";

interface FieldEditorProps {
  field: FieldRow;
  /** Starts the ids of its boxes, as validation names them. */
  id: string;
  update: (patch: Partial<FieldRow>) => void;
  errorFor: StepProps["errorFor"];
}

function FieldEditor({ field, id, update, errorFor }: FieldEditorProps) {
  const at = fieldAt(errorFor);
  return (
    <>
      <Grid>
        <Field {...at(`${id}-name`)} label={copy.name}>
          <TextInput
            value={field.name}
            placeholder={copy.nameExample}
            onChange={(event) => {
              update({ name: event.target.value });
            }}
          />
        </Field>
        <Field {...at(`${id}-selector`)} label={copy.selector}>
          <TextInput
            value={field.selector}
            placeholder={copy.selectorExample}
            onChange={(event) => {
              update({ selector: event.target.value });
            }}
          />
        </Field>
      </Grid>
      <Grid>
        <Field {...at(`${id}-type`)} label={copy.type}>
          <OptionSelect
            value={field.fieldType}
            options={FIELD_TYPES}
            onChange={(fieldType) => {
              update({ fieldType });
            }}
          />
        </Field>
        <Field {...at(`${id}-export`)} label={copy.storedAs}>
          <OptionSelect
            value={field.exportType}
            options={EXPORT_TYPES}
            onChange={(exportType) => {
              update({ exportType });
            }}
          />
        </Field>
      </Grid>
      <Field label={copy.transforms} hint={copy.transformsHint}>
        {(control) => (
          <TransformPipeline
            id={control.id}
            transforms={field.transforms}
            onChange={(transforms) => {
              update({ transforms });
            }}
          />
        )}
      </Field>
    </>
  );
}

export interface ManualFieldsProps {
  fields: FieldRow[];
  onChange: (fields: FieldRow[]) => void;
  errorFor: StepProps["errorFor"];
}

/** Extraction fields written by hand: a name, an XPath and the transforms applied to its value. */
export function ManualFields({ fields, onChange, errorFor }: ManualFieldsProps) {
  return (
    <div>
      {fields.map((field, index) => (
        <Group
          key={index}
          title={field.name || copy.field(index + 1)}
          onRemove={() => {
            onChange(withoutRow(fields, index));
          }}
        >
          <FieldEditor
            field={field}
            id={`bp-field-${String(index)}`}
            errorFor={errorFor}
            update={(patch) => {
              onChange(withRow(fields, index, patch));
            }}
          />
        </Group>
      ))}
      <Button
        onClick={() => {
          onChange([...fields, BLANK_FIELD]);
        }}
      >
        {copy.addField}
      </Button>
    </div>
  );
}
