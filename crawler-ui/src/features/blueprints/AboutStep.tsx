import { SectionTitle } from "../common";
import { Grid, TextInput } from "../../shared/ui";
import { bpId, fieldWith } from "./formField";

/** What the blueprint is called and what it looks for. */
export default function AboutStep({ form, set, errorFor }) {
  const field = fieldWith(errorFor);
  return (
    <section aria-labelledby="sec-basics">
      <SectionTitle id="sec-basics">Basics</SectionTitle>
      <Grid>
        {field(
          "Blueprint ID",
          bpId("blueprint_id"),
          (a, bad) => (
            <TextInput
              {...a}
              invalid={bad}
              value={form.blueprintId}
              placeholder="my_topic_crawl"
              onChange={(e) => set({ blueprintId: e.target.value })}
            />
          ),
          { hint: "A short name for this blueprint." },
        )}
        {field(
          "Run ID",
          bpId("id"),
          (a, bad) => (
            <TextInput
              {...a}
              invalid={bad}
              value={form.runId}
              placeholder="run_1"
              onChange={(e) => set({ runId: e.target.value })}
            />
          ),
          { hint: "Labels the crawls it produces." },
        )}
      </Grid>
      {field(
        "Target topic",
        bpId("target_topic"),
        (a, bad) => (
          <TextInput
            {...a}
            invalid={bad}
            value={form.targetTopic}
            placeholder="e.g. Type 2 diabetes"
            onChange={(e) => set({ targetTopic: e.target.value })}
          />
        ),
        { hint: "The crawler scores every link against this." },
      )}
    </section>
  );
}
