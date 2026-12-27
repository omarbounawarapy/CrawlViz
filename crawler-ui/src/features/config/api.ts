/**
 * The config feature's calls to the API: the settings and their schema, presets, live
 * changes, LLM providers and keys, and the prompt preview. Saves apply from the next crawl;
 * a live change applies to the running one. Reads take the signal `useApiResource` hands them.
 */
import { request } from "../../shared/api";
import type { PromptSettings } from "./crawlSettings";
import type { SettingsSchema, ValueProblem } from "./settingsFields";
import type { SettingsValues } from "./settingsValues";

/** `values` are the checked settings under their current names, only when they are valid. */
export interface SettingsCheck {
  valid: boolean;
  errors: ValueProblem[];
  values?: SettingsValues | null;
}

/** A provider, the models blueprints use from it and how many keys are stored. */
export interface ProviderSummary {
  models: string[];
  keys: number;
  needs_key: boolean;
}

/** A stored API key, never shown whole. */
export interface MaskedKey {
  id: string;
  last4: string;
  /** Null until a crawl uses it. */
  last_used: number | null;
}

/** One part of the scoring prompt, and whether a person may change it. */
export interface PromptBlock {
  id: string;
  title: string;
  kind: "editable" | "generated" | "locked";
  note: string;
  text: string;
}

export interface PromptPreview {
  blocks: PromptBlock[];
  prompt: string;
}

export interface PromptPreviewRequest extends PromptSettings {
  target: string;
  strategy: string;
}

/** A JSON file as the server writes it and takes it back. */
export type JsonFile = Record<string, unknown>;

/** A starting point of the goal guide, with the settings it stands for. */
export interface PresetGoal {
  label: string;
  description: string;
  values: SettingsValues;
}

/** The presets by name; `labels` and `descriptions` cover the built-in ones. */
export interface PresetList {
  builtin: Record<string, SettingsValues>;
  labels: Partial<Record<string, string>>;
  descriptions: Partial<Record<string, string>>;
  user: Record<string, SettingsValues>;
  goals: Record<string, PresetGoal>;
}

const presetPath = (name: string) => `/config/presets/${encodeURIComponent(name)}`;

export const fetchConfigSchema = (signal?: AbortSignal) => request<SettingsSchema>("GET", "/config/schema", { signal });
export const fetchConfig = (signal?: AbortSignal) => request<SettingsValues>("GET", "/config", { signal });
export const fetchConfigDefaults = (signal?: AbortSignal) =>
  request<SettingsValues>("GET", "/config/defaults", { signal });
export const saveConfig = (values: SettingsValues) => request<SettingsValues>("PUT", "/config", { body: { values } });
export const validateConfig = (values: SettingsValues) =>
  request<SettingsCheck>("POST", "/config/validate", { body: { values } });
export const exportConfig = () => request<JsonFile>("GET", "/config/export");
export const resetConfig = (section?: string) =>
  request<SettingsValues>("POST", `/config/reset${section ? `?section=${encodeURIComponent(section)}` : ""}`);
export const patchLiveConfig = (values: SettingsValues) =>
  request<unknown>("PATCH", "/config/live", { body: { values } });

export const fetchPresets = (signal?: AbortSignal) => request<PresetList>("GET", "/config/presets", { signal });
/** Without `values`, the server saves the current settings under `name`. */
export const savePreset = (name: string, values?: SettingsValues) =>
  request<{ saved: string }>("PUT", presetPath(name), values ? { body: { values } } : {});
export const deletePreset = (name: string) => request<{ removed: string }>("DELETE", presetPath(name));
/** One preset as a file `importPresets` takes back. */
export const exportPreset = (name: string) => request<JsonFile>("GET", `${presetPath(name)}/export`);
export const importPresets = (document: JsonFile) =>
  request<{ imported: string[] }>("POST", "/config/presets/import", { body: document });

export const fetchProviders = (signal?: AbortSignal) =>
  request<Record<string, ProviderSummary>>("GET", "/config/providers", { signal });
export const fetchKeys = (signal?: AbortSignal) => request<Record<string, MaskedKey[]>>("GET", "/keys", { signal });
export const addKey = (provider: string, key: string) =>
  request<{ id: string }>("POST", "/keys", { body: { provider, key } });
export const removeKey = (provider: string, id: string) =>
  request<{ removed: string }>("DELETE", `/keys/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`);

export const previewPrompt = (body: PromptPreviewRequest) =>
  request<PromptPreview>("POST", "/config/prompts/preview", { body });
