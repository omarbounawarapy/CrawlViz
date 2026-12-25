import { fetchConfig, fetchConfigDefaults, fetchConfigSchema } from "./api";
import type { SettingsSchema } from "./settingsFields";
import type { SettingsValues } from "./settingsValues";

export interface LoadedSettings {
  schema: SettingsSchema;
  saved: SettingsValues;
  defaults: SettingsValues;
}

/** What a settings editor needs to draw: the schema, the saved values and the built-in defaults. */
export async function loadSettings(signal?: AbortSignal): Promise<LoadedSettings> {
  const [schema, saved, defaults] = await Promise.all([
    fetchConfigSchema(signal),
    fetchConfig(signal),
    fetchConfigDefaults(signal),
  ]);
  return { schema, saved, defaults };
}
