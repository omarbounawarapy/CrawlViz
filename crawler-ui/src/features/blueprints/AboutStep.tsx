import { Field, Grid, TextInput } from "../../shared/ui";
import { SectionTitle } from "../common";
import { fieldAt, type StepProps } from "./formField";
import { aboutMessages as copy } from "./messages";

const TITLE_ID = "sec-basics";

/** What the blueprint is called and what it looks for. */
export function AboutStep({ form, set, errorFor }: StepProps) {
  const at = fieldAt(errorFor);
  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      <Grid>
        <Field {...at("bp-blueprint_id")} label={copy.blueprintId} hint={copy.blueprintIdHint}>
          <TextInput
            value={form.blueprintId}
            placeholder={copy.blueprintIdExample}
            onChange={(event) => {
              set({ blueprintId: event.target.value });
            }}
          />
        </Field>
        <Field {...at("bp-id")} label={copy.runId} hint={copy.runIdHint}>
          <TextInput
            value={form.runId}
            placeholder={copy.runIdExample}
            onChange={(event) => {
              set({ runId: event.target.value });
            }}
          />
        </Field>
      </Grid>
      <Field {...at("bp-target_topic")} label={copy.topic} hint={copy.topicHint}>
        <TextInput
          value={form.targetTopic}
          placeholder={copy.topicExample}
          onChange={(event) => {
            set({ targetTopic: event.target.value });
          }}
        />
      </Field>
    </section>
  );
}
