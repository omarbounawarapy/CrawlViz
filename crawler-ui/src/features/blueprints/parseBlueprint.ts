import type { BlueprintFile } from "./blueprintFormat";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isListOfObjects = (value: unknown) => Array.isArray(value) && value.every(isObject);
const isObjectOfObjects = (value: unknown) => isObject(value) && Object.values(value).every(isObject);

const SECTIONS = ["scoring", "expansion", "extraction", "stop_conditions"];

/** What keeps a JSON value from being read as a blueprint, or null. Parts that are missing are fine. */
function shapeProblem(value: unknown): string | null {
  if (!isObject(value)) return "a blueprint is an object, in { }";
  const wrong = SECTIONS.find((name) => value[name] !== undefined && !isObject(value[name]));
  if (wrong) return `"${wrong}" is an object, in { }`;
  if (!isListOfObjects(value.seeds ?? [])) return '"seeds" is a list of objects';
  if (!isObjectOfObjects(value.domains ?? {})) return '"domains" is an object with one object per domain';
  const fields = (isObject(value.extraction) && value.extraction.fields) || {};
  if (!isObject(fields) || !isObjectOfObjects(fields)) return '"fields" is an object with one object per field';
  const steps = Object.values(fields).map((field) => (isObject(field) && field.transform) || []);
  return steps.every(isListOfObjects) ? null : '"transform" is a list of objects';
}

/**
 * The blueprint written as JSON.
 *
 * @throws {Error} when the text is not JSON, or its parts are not the kind a blueprint has.
 */
export function parseBlueprint(json: string): BlueprintFile {
  const value: unknown = JSON.parse(json);
  const problem = shapeProblem(value);
  if (problem !== null) throw new Error(problem);
  return value as BlueprintFile; // checked just above
}
