import { fetchConfig, fetchConfigDefaults, fetchConfigSchema } from "./api";

/**
 * What a settings editor needs to draw: the schema, the saved values and the built-in defaults.
 * @param {AbortSignal} [signal]
 */
export async function loadSettings(signal) {
  const [schema, saved, defaults] = await Promise.all([
    fetchConfigSchema(signal),
    fetchConfig(signal),
    fetchConfigDefaults(signal),
  ]);
  return { schema, saved, defaults };
}
