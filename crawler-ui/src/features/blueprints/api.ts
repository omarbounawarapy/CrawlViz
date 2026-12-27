/**
 * The blueprints feature's calls to the API: the stored blueprint templates. Reads take an
 * optional signal, so a caller can cancel a load it no longer needs.
 */
import { request } from "../../shared/api";
import type { BlueprintFile } from "./blueprintFormat";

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
export type TemplateReply = { content?: BlueprintFile } & BlueprintFile;

const templatePath = (name: string) => `/templates/${encodeURIComponent(name)}`;

export const fetchTemplates = (signal?: AbortSignal) => request<TemplateList>("GET", "/templates", { signal });

export const fetchTemplate = (name: string, signal?: AbortSignal) =>
  request<TemplateReply>("GET", templatePath(name), { signal });

export const createTemplate = (name: string, content: BlueprintFile) =>
  request<unknown>("POST", `/templates?name=${encodeURIComponent(name)}`, { body: { content } });

export const updateTemplate = (name: string, content: BlueprintFile) =>
  request<unknown>("PUT", templatePath(name), { body: { content } });

export const deleteTemplate = (name: string) => request<unknown>("DELETE", templatePath(name));

export const fetchProviderModels = (provider: string, signal?: AbortSignal) =>
  request<ProviderModels>("GET", `/config/providers/${encodeURIComponent(provider)}/models`, { signal });

/** Whether a model answered as scoring needs it to; `message` says what to do if it did not. */
export interface ConnectionReport {
  ok: boolean;
  problem: string | null;
  message: string;
  latency_ms: number;
}

/** Sends the model one request of a few tokens. */
export const checkModelConnection = (provider: string, model: string) =>
  request<ConnectionReport>("POST", `/api/v2/llm/providers/${encodeURIComponent(provider)}/test`, {
    body: { model },
  });

/** An extraction field a model proposed, with what its selector found on the sample pages. */
export interface ProposedField {
  name: string;
  selector: string;
  type: "scalar" | "list";
  export_type: "text" | "real" | "int" | "json";
  description: string;
  samples: string[];
  pages_matched: number;
}

export interface ExtractionProposal {
  fields: ProposedField[];
  left_out: { name: string; reason: string }[];
  pages: string[];
  input_tokens: number;
  output_tokens: number;
}

export interface ProposalRequest {
  urls: string[];
  provider: string;
  model: string;
  wanted: string;
}

export const proposeExtraction = (body: ProposalRequest) =>
  request<ExtractionProposal>("POST", "/blueprints/propose-extraction", { body });
