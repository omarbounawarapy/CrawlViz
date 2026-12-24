import { SectionTitle } from "../common";
import { Field, Grid, TextInput } from "../../shared/ui";
import FormNumberField from "./FormNumberField";
import { bpId, fieldWith } from "./formField";

/** When the crawl stops. */
export default function LimitsStep({ form, set, errorFor }) {
  const field = fieldWith(errorFor);
  return (
    <section aria-labelledby="sec-stop">
      <SectionTitle id="sec-stop">Stop conditions</SectionTitle>
      <Grid>
        {field("Max pages", bpId("max_nodes"), (a, bad) => (
          <FormNumberField {...a} invalid={bad} value={form.maxNodes} onChange={(text) => set({ maxNodes: text })} />
        ))}
        {field(
          "Max depth",
          bpId("max_depth"),
          (a, bad) => (
            <FormNumberField {...a} invalid={bad} value={form.maxDepth} onChange={(text) => set({ maxDepth: text })} />
          ),
          { hint: "Links followed from a starting page." },
        )}
      </Grid>
      <Grid>
        {field("Max duration (ms)", bpId("max_duration"), (a, bad) => (
          <FormNumberField
            {...a}
            invalid={bad}
            value={form.maxDuration}
            onChange={(text) => set({ maxDuration: text })}
          />
        ))}
        {field(
          "No-progress timeout (ms)",
          bpId("no_progress_timeout"),
          (a, bad) => (
            <FormNumberField
              {...a}
              invalid={bad}
              value={form.noProgressTimeout}
              onChange={(text) => set({ noProgressTimeout: text })}
            />
          ),
          { hint: "Stops if no new page is found for this long." },
        )}
      </Grid>
      <Field label="Stop URL (optional)" hint="Stop as soon as this page is reached. Leave empty to disable.">
        {(a) => <TextInput {...a} value={form.stopUrl} onChange={(e) => set({ stopUrl: e.target.value })} />}
      </Field>
    </section>
  );
}
