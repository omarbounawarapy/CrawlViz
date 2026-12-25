import AboutStep from "./AboutStep";
import { BACKENDS, LOCAL_PROVIDER } from "./blueprintFormat";
import ExtractionStep from "./ExtractionStep";
import LimitsStep from "./LimitsStep";
import RelevanceStep from "./RelevanceStep";
import SourcesStep from "./SourcesStep";

function BackendList() {
  return (
    <datalist id="bp-backends">
      {BACKENDS.map((b) => (
        <option key={b} value={b}>
          {b === LOCAL_PROVIDER ? "a model on your machine: Ollama, LM Studio, vLLM, llama.cpp" : undefined}
        </option>
      ))}
    </datalist>
  );
}

const STEP_FORMS = {
  about: AboutStep,
  sources: SourcesStep,
  relevance: RelevanceStep,
  extraction: ExtractionStep,
  limits: LimitsStep,
};

/** The fields of one step of the blueprint form. */
export default function BlueprintForm({ form, set, errorFor, step }) {
  const StepForm = STEP_FORMS[step];
  return (
    <div>
      <BackendList />
      <StepForm form={form} set={set} errorFor={errorFor} />
    </div>
  );
}
