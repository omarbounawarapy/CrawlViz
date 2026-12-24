/**
 * The blueprints feature's calls to the API: the stored blueprint templates. Reads take an
 * optional signal, so a caller can cancel a load it no longer needs.
 */
import { request } from "../../shared/api";

export interface TemplateList {
  templates: string[];
}

/** A chat model a provider offers; what the provider does not say is null. */
export interface OfferedModel {
  id: string;
  name: string | null;
  context_tokens: number | null;
  usd_per_million_input: number | null;
  usd_per_million_output: number | null;
}

export interface ProviderModels {
  provider: string;
  models: OfferedModel[];
}

/** A stored blueprint: the backend sends it wrapped in `content` or bare. */
export type TemplateReply = { content?: Record<string, unknown> } & Record<string, unknown>;

const templatePath = (name: string) => `/templates/${encodeURIComponent(name)}`;

export const fetchTemplates = (signal?: AbortSignal) => request<TemplateList>("GET", "/templates", { signal });

export const fetchTemplate = (name: string, signal?: AbortSignal) =>
  request<TemplateReply>("GET", templatePath(name), { signal });

export const createTemplate = (name: string, content: Record<string, unknown>) =>
  request<unknown>("POST", `/templates?name=${encodeURIComponent(name)}`, { body: { content } });

export const updateTemplate = (name: string, content: Record<string, unknown>) =>
  request<unknown>("PUT", templatePath(name), { body: { content } });

export const deleteTemplate = (name: string) => request<unknown>("DELETE", templatePath(name));

export const fetchProviderModels = (provider: string, signal?: AbortSignal) =>
  request<ProviderModels>("GET", `/config/providers/${encodeURIComponent(provider)}/models`, { signal });
