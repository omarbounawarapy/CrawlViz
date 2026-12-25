import { Button, Field, Grid, Group, Select, TextInput } from "../../shared/ui";
import { BLANK_FIELD } from "./blueprintForm";
import { EXPORT_TYPES, FIELD_TYPES } from "./blueprintFormat";
import { bpId } from "./formField";
import TransformPipeline from "./TransformPipeline";

/** Extraction fields written by hand: a name, an XPath and the transforms applied to its value. */
export default function ManualFields({ fields, onChange, errorFor }) {
  const add = () => onChange([...fields, BLANK_FIELD]);
  const rm = (i) => onChange(fields.filter((_, idx) => idx !== i));
  const upd = (i, patch) => onChange(fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));

  return (
    <div>
      {fields.map((f, i) => (
        <Group key={i} title={f.name || `Field ${i + 1}`} onRemove={() => rm(i)}>
          <Grid>
            <Field label="Name" id={bpId("field", i, "name")} error={errorFor(bpId("field", i, "name"))}>
              <TextInput value={f.name} placeholder="e.g. title" onChange={(e) => upd(i, { name: e.target.value })} />
            </Field>
            <Field
              label="XPath selector"
              id={bpId("field", i, "selector")}
              error={errorFor(bpId("field", i, "selector"))}
            >
              {(a) => (
                <TextInput
                  {...a}
                  invalid={!!errorFor(a.id)}
                  value={f.selector}
                  placeholder="//h1[@id='firstHeading']"
                  onChange={(e) => upd(i, { selector: e.target.value })}
                />
              )}
            </Field>
          </Grid>
          <Grid>
            <Field label="Type" id={bpId("field", i, "type")} error={errorFor(bpId("field", i, "type"))}>
              <Select value={f.fieldType} onChange={(e) => upd(i, { fieldType: e.target.value })}>
                {FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Stored as" id={bpId("field", i, "export")} error={errorFor(bpId("field", i, "export"))}>
              <Select value={f.exportType} onChange={(e) => upd(i, { exportType: e.target.value })}>
                {EXPORT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
          </Grid>
          <Field label="Transforms" hint="Applied in order to each extracted value.">
            {(a) => (
              <div id={a.id}>
                <TransformPipeline transforms={f.transforms} onChange={(transforms) => upd(i, { transforms })} />
              </div>
            )}
          </Field>
        </Group>
      ))}
      <Button onClick={add}>Add field</Button>
    </div>
  );
}
