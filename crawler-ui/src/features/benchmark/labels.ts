/** The labels of a page: how relevant it is to the topic, as the judge and the annotators grade it. */
import { formatDecimal } from "../../shared/lib";

export const GRADES = [0, 1, 2] as const;
export type Grade = (typeof GRADES)[number];

export const GRADE_NAMES: Readonly<Record<Grade, string>> = {
  0: "Not relevant (0)",
  1: "Topical (1)",
  2: "Target (2)",
};

/** The lowest label that counts as relevant. */
export const RELEVANT_FROM: Grade = 1;

const isGrade = (label: number): label is Grade => (GRADES as readonly number[]).includes(label);

export const gradeName = (label: number): string => (isGrade(label) ? GRADE_NAMES[label] : `Label ${String(label)}`);

/** What the benchmark tables say for a figure a run did not record. */
export const NOT_AVAILABLE = "n/a";

export const figure = (value: number | null | undefined, digits: number): string =>
  value == null ? NOT_AVAILABLE : formatDecimal(value, digits);
