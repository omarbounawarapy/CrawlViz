import AboutStep from "./AboutStep";
import { BACKENDS } from "./blueprintModel";
import ExtractionStep from "./ExtractionStep";
import LimitsStep from "./LimitsStep";
import RelevanceStep from "./RelevanceStep";
import SourcesStep from "./SourcesStep";

function BackendList() {
  return (
    <datalist id="bp-backends">
      {BACKENDS.map((b) => (
        <option key={b} value={b} />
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
export default function BlueprintForm({ form, setForm, errorFor, step }) {
  const StepForm = STEP_FORMS[step];
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  return (
    <div>
      <BackendList />
      <StepForm form={form} set={set} errorFor={errorFor} />
    </div>
  );
}
