import { formatDuration } from "../../shared/lib";
import { Field, Grid, TextInput } from "../../shared/ui";
import { SectionTitle } from "../common";
import type { NumberText } from "./blueprintForm";
import { fieldAt, type StepProps } from "./formField";
import { FormNumberField } from "./FormNumberField";
import { limitMessages as copy } from "./messages";

const TITLE_ID = "sec-stop";
const MS_PER_SECOND = 1000;

/** A long limit in seconds is hard to read, so the hint says it in minutes, hours or days. */
const lengthOf = (seconds: NumberText) =>
  seconds === "" ? "" : copy.length(formatDuration(Number(seconds) * MS_PER_SECOND));

/** When the crawl stops. */
export function LimitsStep({ form, set, errorFor }: StepProps) {
  const at = fieldAt(errorFor);
  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      <Grid>
        <Field {...at("bp-max_nodes")} label={copy.pages}>
          <FormNumberField
            value={form.maxNodes}
            onChange={(maxNodes) => {
              set({ maxNodes });
            }}
          />
        </Field>
        <Field {...at("bp-max_depth")} label={copy.depth} hint={copy.depthHint}>
          <FormNumberField
            value={form.maxDepth}
            onChange={(maxDepth) => {
              set({ maxDepth });
            }}
          />
        </Field>
      </Grid>
      <Grid>
        <Field {...at("bp-max_duration")} label={copy.duration} hint={lengthOf(form.maxDuration)}>
          <FormNumberField
            value={form.maxDuration}
            onChange={(maxDuration) => {
              set({ maxDuration });
            }}
          />
        </Field>
        <Field
          {...at("bp-no_progress_timeout")}
          label={copy.noProgress}
          hint={`${copy.noProgressHint} ${lengthOf(form.noProgressTimeout)}`}
        >
          <FormNumberField
            value={form.noProgressTimeout}
            onChange={(noProgressTimeout) => {
              set({ noProgressTimeout });
            }}
          />
        </Field>
      </Grid>
      <Field label={copy.stopUrl} hint={copy.stopUrlHint}>
        <TextInput
          value={form.stopUrl}
          onChange={(event) => {
            set({ stopUrl: event.target.value });
          }}
        />
      </Field>
    </section>
  );
}
