import { Button, Field, Grid, TextInput } from "../../shared/ui";
import { SectionTitle } from "../common";
import { BACKENDS, EXPANSION_STYLES, LOCAL_PROVIDER, STRATEGIES } from "./blueprintFormat";
import ConnectionTest from "./ConnectionTest";
import { fieldAt, type StepProps } from "./formField";
import { FormNumberField } from "./FormNumberField";
import { relevanceMessages as copy } from "./messages";
import { ModelInput } from "./ModelInput";
import { OptionSelect } from "./OptionSelect";
import styles from "./RelevanceStep.module.css";
import { useProviderModels } from "./useProviderModels";

const SCORING_TITLE_ID = "sec-scoring";
const EXPANSION_TITLE_ID = "sec-expansion";
const BACKENDS_ID = "bp-backends";

function BackendList() {
  return (
    <datalist id={BACKENDS_ID}>
      {BACKENDS.map((backend) => (
        <option key={backend} value={backend}>
          {backend === LOCAL_PROVIDER ? copy.localServers : undefined}
        </option>
      ))}
    </datalist>
  );
}

/** One press for both uses of a model, since a local crawl should reach no hosted one. */
function LocalModelChoice({ form, set }: Pick<StepProps, "form" | "set">) {
  if (form.scoringType === LOCAL_PROVIDER && form.llmType === LOCAL_PROVIDER) return null;
  return (
    <div className={styles.local}>
      <Button
        onClick={() => {
          set({ scoringType: LOCAL_PROVIDER, modelInformation: "", llmType: LOCAL_PROVIDER, llmModel: "" });
        }}
      >
        {copy.useLocal}
      </Button>
      <p>{copy.localNote}</p>
    </div>
  );
}

function Scoring({ form, set, errorFor }: StepProps) {
  const at = fieldAt(errorFor);
  const { models, hint, refetch } = useProviderModels(form.scoringType);
  return (
    <section aria-labelledby={SCORING_TITLE_ID}>
      <SectionTitle id={SCORING_TITLE_ID}>{copy.scoring}</SectionTitle>
      <LocalModelChoice form={form} set={set} />
      <Field {...at("bp-strategy")} label={copy.strategy}>
        <OptionSelect
          value={form.scoringStrategy}
          options={STRATEGIES}
          onChange={(scoringStrategy) => {
            set({ scoringStrategy });
          }}
        />
      </Field>
      <Grid>
        <Field {...at("bp-scoring-type")} label={copy.provider} hint={copy.providerHint}>
          <TextInput
            list={BACKENDS_ID}
            value={form.scoringType}
            onChange={(event) => {
              set({ scoringType: event.target.value });
            }}
          />
        </Field>
        <Field {...at("bp-scoring-model")} label={copy.model} hint={hint}>
          <ModelInput
            listId="bp-scoring-models"
            models={models}
            value={form.modelInformation}
            onChange={(event) => {
              set({ modelInformation: event.target.value });
            }}
          />
        </Field>
      </Grid>
      <ConnectionTest
        key={`${form.scoringType} ${form.modelInformation}`}
        provider={form.scoringType}
        model={form.modelInformation}
        purpose="scoring"
        onTested={refetch}
      />
    </section>
  );
}

function Expansion({ form, set, errorFor }: StepProps) {
  const at = fieldAt(errorFor);
  const { models, hint, refetch } = useProviderModels(form.llmType);
  return (
    <section aria-labelledby={EXPANSION_TITLE_ID}>
      <SectionTitle id={EXPANSION_TITLE_ID}>{copy.expansion}</SectionTitle>
      <Grid>
        <Field {...at("bp-expansion-style")} label={copy.style}>
          <OptionSelect
            value={form.expansionStyle}
            options={EXPANSION_STYLES}
            onChange={(expansionStyle) => {
              set({ expansionStyle });
            }}
          />
        </Field>
        <Field {...at("bp-num-descriptions")} label={copy.descriptions} hint={copy.descriptionsHint}>
          <FormNumberField
            value={form.numDescriptions}
            onChange={(numDescriptions) => {
              set({ numDescriptions });
            }}
          />
        </Field>
      </Grid>
      <Grid>
        <Field {...at("bp-llm-type")} label={copy.backend}>
          <TextInput
            list={BACKENDS_ID}
            value={form.llmType}
            onChange={(event) => {
              set({ llmType: event.target.value });
            }}
          />
        </Field>
        <Field {...at("bp-llm-model")} label={copy.llmModel} hint={hint}>
          <ModelInput
            listId="bp-llm-models"
            models={models}
            value={form.llmModel}
            onChange={(event) => {
              set({ llmModel: event.target.value });
            }}
          />
        </Field>
      </Grid>
      <ConnectionTest
        key={`${form.llmType} ${form.llmModel}`}
        provider={form.llmType}
        model={form.llmModel}
        purpose="expansion"
        onTested={refetch}
      />
    </section>
  );
}

/** How links are scored and how the topic is expanded. */
export function RelevanceStep(props: StepProps) {
  return (
    <>
      <BackendList />
      <Scoring {...props} />
      <Expansion {...props} />
    </>
  );
}
