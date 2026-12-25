import type { BlueprintFormState } from "./blueprintForm";

/** What each step of the form is handed. */
export interface StepProps {
  form: BlueprintFormState;
  set: (patch: Partial<BlueprintFormState>) => void;
  /** The validation error filed under a field's id. */
  errorFor: (id: string) => string | undefined;
}

/** A field's id and the validation error filed under it, for `Field`. */
export const fieldAt = (errorFor: StepProps["errorFor"]) => (id: string) => ({ id, error: errorFor(id) });

export const withoutRow = <Row>(rows: Row[], index: number) => rows.filter((_, each) => each !== index);

export const withRow = <Row>(rows: Row[], index: number, patch: Partial<Row>) =>
  rows.map((row, each) => (each === index ? { ...row, ...patch } : row));
