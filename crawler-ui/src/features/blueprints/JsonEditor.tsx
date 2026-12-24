import { Field, TextArea } from "../../shared/ui";

/** Tall enough to show most of a small blueprint at once. */
const VISIBLE_LINES = 26;

export interface JsonEditorProps {
  value: string;
  onChange: (json: string) => void;
}

/** The blueprint as raw JSON. */
export default function JsonEditor({ value, onChange }: JsonEditorProps) {
  return (
    <Field label="Blueprint JSON" id="bp-json">
      <TextArea
        code
        rows={VISIBLE_LINES}
        spellCheck={false}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </Field>
  );
}
