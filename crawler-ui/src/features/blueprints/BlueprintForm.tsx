import type { ComponentType } from "react";
import { AboutStep } from "./AboutStep";
import type { StepId } from "./blueprintSteps";
import { ExtractionStep } from "./ExtractionStep";
import type { StepProps } from "./formField";
import { LimitsStep } from "./LimitsStep";
import { RelevanceStep } from "./RelevanceStep";
import { SourcesStep } from "./SourcesStep";

export type FormStepId = Exclude<StepId, "review">;

const STEP_FORMS: Record<FormStepId, ComponentType<StepProps>> = {
  about: AboutStep,
  sources: SourcesStep,
  relevance: RelevanceStep,
  extraction: ExtractionStep,
  limits: LimitsStep,
};

/** The fields of one step of the blueprint form. */
export function BlueprintForm({ step, ...props }: StepProps & { step: FormStepId }) {
  const StepForm = STEP_FORMS[step];
  return <StepForm {...props} />;
}
