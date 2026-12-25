import { SectionTitle } from "../common";
import { Button, Field, Grid, Select, TextInput } from "../../shared/ui";
import { EXPANSION_STYLES, LOCAL_PROVIDER, STRATEGIES } from "./blueprintFormat";
import ConnectionTest from "./ConnectionTest";
import FormNumberField from "./FormNumberField";
import { bpId, fieldWith } from "./formField";
import ModelInput from "./ModelInput";
import { useProviderModels } from "./useProviderModels";

/** One press for both uses of a model, since a local crawl should reach no hosted one. */
function LocalModelChoice({ form, set }) {
  if (form.scoringType === LOCAL_PROVIDER && form.llmType === LOCAL_PROVIDER) return null;
  const choose = () =>
    set({ scoringType: LOCAL_PROVIDER, modelInformation: "", llmType: LOCAL_PROVIDER, llmModel: "" });
  return (
    <p style={{ marginBlockEnd: "var(--space-md)", lineHeight: 1.8 }}>
      <Button onClick={choose}>Use a model on this machine</Button> No API key, no daily limit, and no page leaves the
      machine. It needs a server such as Ollama.
    </p>
  );
}

function TestOf({ provider, model, purpose, onTested }) {
  return (
    <ConnectionTest
      key={`${provider} ${model}`}
      provider={provider}
      model={model}
      purpose={purpose}
      onTested={onTested}
    />
  );
}

/** How links are scored and how the topic is expanded. */
export default function RelevanceStep({ form, set, errorFor }) {
  const field = fieldWith(errorFor);
  const scoring = useProviderModels(form.scoringType);
  const expansion = useProviderModels(form.llmType);
  return (
    <>
      <section aria-labelledby="sec-scoring">
        <SectionTitle id="sec-scoring">Scoring</SectionTitle>
        <LocalModelChoice form={form} set={set} />
        <Field label="Strategy" id={bpId("strategy")} error={errorFor(bpId("strategy"))}>
          {(a) => (
            <Select {...a} value={form.scoringStrategy} onChange={(e) => set({ scoringStrategy: e.target.value })}>
              {STRATEGIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Grid>
          {field(
            "Scoring provider",
            bpId("scoring-type"),
            (a, bad) => (
              <TextInput
                {...a}
                invalid={bad}
                list="bp-backends"
                value={form.scoringType}
                onChange={(e) => set({ scoringType: e.target.value })}
              />
            ),
            { hint: "The LLM service that scores links. Its endpoint is set under Providers." },
          )}
          {field(
            "Scoring model",
            bpId("scoring-model"),
            (a, bad) => (
              <ModelInput
                {...a}
                invalid={bad}
                models={scoring.models}
                value={form.modelInformation}
                onChange={(e) => set({ modelInformation: e.target.value })}
              />
            ),
            { hint: scoring.hint },
          )}
        </Grid>
        <TestOf
          provider={form.scoringType}
          model={form.modelInformation}
          purpose="scoring"
          onTested={scoring.refetch}
        />
      </section>
      <section aria-labelledby="sec-expansion">
        <SectionTitle id="sec-expansion">Expansion</SectionTitle>
        <Grid>
          <Field label="Style" id={bpId("expansion-style")} error={errorFor(bpId("expansion-style"))}>
            {(a) => (
              <Select {...a} value={form.expansionStyle} onChange={(e) => set({ expansionStyle: e.target.value })}>
                {EXPANSION_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {field(
            "Descriptions per topic",
            bpId("num-descriptions"),
            (a, bad) => (
              <FormNumberField
                {...a}
                invalid={bad}
                value={form.numDescriptions}
                onChange={(text) => set({ numDescriptions: text })}
              />
            ),
            { hint: "How many descriptions of the topic the LLM writes; links are compared against them." },
          )}
        </Grid>
        <Grid>
          {field("LLM backend", bpId("llm-type"), (a, bad) => (
            <TextInput
              {...a}
              invalid={bad}
              list="bp-backends"
              value={form.llmType}
              onChange={(e) => set({ llmType: e.target.value })}
            />
          ))}
          {field(
            "LLM model",
            bpId("llm-model"),
            (a, bad) => (
              <ModelInput
                {...a}
                invalid={bad}
                models={expansion.models}
                value={form.llmModel}
                onChange={(e) => set({ llmModel: e.target.value })}
              />
            ),
            { hint: expansion.hint },
          )}
        </Grid>
        <TestOf provider={form.llmType} model={form.llmModel} purpose="expansion" onTested={expansion.refetch} />
      </section>
    </>
  );
}
