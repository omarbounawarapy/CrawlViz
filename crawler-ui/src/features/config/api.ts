/**
 * The config feature's calls to the API: the settings and their schema, presets, live
 * changes, LLM providers and keys, and the prompt preview. Saves apply from the next crawl;
 * a live change applies to the running one.
 */
import { request } from "../../shared/api";

/** Settings as nested sections of values, the shape `RuntimeConfig` dumps to JSON. */
export type SettingsValues = Record<string, unknown>;
/** A JSON reply the screens read field by field; typed precisely once the OpenAPI types are generated. */
export type JsonObject = Record<string, unknown>;

const presetPath = (name: string) => `/config/presets/${encodeURIComponent(name)}`;

export const fetchConfigSchema = () => request<JsonObject>("GET", "/config/schema");
export const fetchConfig = () => request<SettingsValues>("GET", "/config");
export const fetchConfigDefaults = () => request<SettingsValues>("GET", "/config/defaults");
export const saveConfig = (values: SettingsValues) => request<SettingsValues>("PUT", "/config", { body: { values } });
export const replaceConfig = (values: SettingsValues) =>
  request<SettingsValues>("PUT", "/config/replace", { body: { values } });
export const validateConfig = (values: SettingsValues) =>
  request<JsonObject>("POST", "/config/validate", { body: { values } });
export const exportConfig = () => request<JsonObject>("GET", "/config/export");
export const resetConfig = (section?: string) =>
  request<SettingsValues>("POST", `/config/reset${section ? `?section=${encodeURIComponent(section)}` : ""}`);
export const patchLiveConfig = (values: SettingsValues) =>
  request<JsonObject>("PATCH", "/config/live", { body: { values } });

export const fetchPresets = () => request<JsonObject>("GET", "/config/presets");
/** Without `values`, the server saves the current settings under `name`. */
export const savePreset = (name: string, values?: SettingsValues) =>
  request<JsonObject>("PUT", presetPath(name), values ? { body: { values } } : {});
export const deletePreset = (name: string) => request<JsonObject>("DELETE", presetPath(name));
export const applyPreset = (name: string) => request<SettingsValues>("POST", `${presetPath(name)}/apply`);

export const fetchProviders = () => request<JsonObject>("GET", "/config/providers");
export const fetchKeys = () => request<JsonObject>("GET", "/keys");
export const addKey = (provider: string, key: string) =>
  request<JsonObject>("POST", "/keys", { body: { provider, key } });
export const removeKey = (provider: string, id: string) =>
  request<JsonObject>("DELETE", `/keys/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`);

export const previewPrompt = (body: JsonObject) => request<JsonObject>("POST", "/config/prompts/preview", { body });
