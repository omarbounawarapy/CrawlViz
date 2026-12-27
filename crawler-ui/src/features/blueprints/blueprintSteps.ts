/** The steps of the blueprint form, in order, and which step holds which field. */
export const STEPS = [
  ["about", "About"],
  ["sources", "Sources"],
  ["relevance", "Relevance"],
  ["extraction", "Extraction"],
  ["limits", "Limits"],
  ["review", "Review"],
] as const;

export type StepId = (typeof STEPS)[number][0];

const FIELDS_OF_STEPS: readonly (readonly [StepId, RegExp])[] = [
  ["about", /^bp-(blueprint_id|id|target_topic)$/],
  ["sources", /^bp-(seed|domain)/],
  ["relevance", /^bp-(strategy|scoring|expansion|num-descriptions|llm)/],
  ["extraction", /^bp-(field|extraction)/],
  ["limits", /^bp-(max_|no_progress)/],
];

/** The step that holds the field with this id, or null for a field outside the steps. */
export const stepOf = (fieldId: string): StepId | null =>
  FIELDS_OF_STEPS.find(([, fields]) => fields.test(fieldId))?.[0] ?? null;
