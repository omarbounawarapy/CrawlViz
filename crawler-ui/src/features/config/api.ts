/**
 * The config feature's calls to the API: the settings and their schema, presets, live
 * changes, LLM providers and keys, and the prompt preview. Saves apply from the next crawl;
 * a live change applies to the running one. Reads take the signal `useApiResource` hands them.
 */
import { request } from "../../shared/api";

/** Settings as nested sections of values, the shape `RuntimeConfig` dumps to JSON. */
export type SettingsValues = Record<string, unknown>;
/** A JSON reply the screens read field by field; typed precisely once the OpenAPI types are generated. */
export type JsonObject = Record<string, unknown>;

const presetPath = (name: string) => `/config/presets/${encodeURIComponent(name)}`;

export const fetchConfigSchema = (signal?: AbortSignal) => request<JsonObject>("GET", "/config/schema", { signal });
export const fetchConfig = (signal?: AbortSignal) => request<SettingsValues>("GET", "/config", { signal });
export const fetchConfigDefaults = (signal?: AbortSignal) =>
  request<SettingsValues>("GET", "/config/defaults", { signal });
export const saveConfig = (values: SettingsValues) => request<SettingsValues>("PUT", "/config", { body: { values } });
export const validateConfig = (values: SettingsValues) =>
  request<JsonObject>("POST", "/config/validate", { body: { values } });
export const exportConfig = () => request<JsonObject>("GET", "/config/export");
export const resetConfig = (section?: string) =>
  request<SettingsValues>("POST", `/config/reset${section ? `?section=${encodeURIComponent(section)}` : ""}`);
export const patchLiveConfig = (values: SettingsValues) =>
  request<JsonObject>("PATCH", "/config/live", { body: { values } });

export const fetchPresets = (signal?: AbortSignal) => request<JsonObject>("GET", "/config/presets", { signal });
/** Without `values`, the server saves the current settings under `name`. */
export const savePreset = (name: string, values?: SettingsValues) =>
  request<JsonObject>("PUT", presetPath(name), values ? { body: { values } } : {});
export const deletePreset = (name: string) => request<JsonObject>("DELETE", presetPath(name));
/** One preset as a file `importPresets` takes back. */
export const exportPreset = (name: string) => request<JsonObject>("GET", `${presetPath(name)}/export`);
export const importPresets = (document: JsonObject) =>
  request<{ imported: string[] }>("POST", "/config/presets/import", { body: document });

export const fetchProviders = (signal?: AbortSignal) => request<JsonObject>("GET", "/config/providers", { signal });
export const fetchKeys = (signal?: AbortSignal) => request<JsonObject>("GET", "/keys", { signal });
export const addKey = (provider: string, key: string) =>
  request<JsonObject>("POST", "/keys", { body: { provider, key } });
export const removeKey = (provider: string, id: string) =>
  request<JsonObject>("DELETE", `/keys/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`);

export const previewPrompt = (body: JsonObject) => request<JsonObject>("POST", "/config/prompts/preview", { body });
