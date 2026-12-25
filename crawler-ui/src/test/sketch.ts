/** Test data with only the parts a case is about. Field names and values are still checked. */
export type Sketch<T> = T extends readonly (infer Item)[]
  ? readonly Sketch<Item>[]
  : T extends object
    ? { [Key in keyof T]?: Sketch<T[Key]> }
    : T;

export const sketch = <T>(parts: Sketch<T>) => parts as T;

/** The value, or a failed test that says it is missing. */
export function must<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("The test expected a value here and found none.");
  return value;
}
