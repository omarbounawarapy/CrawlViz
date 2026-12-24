/** How crawls run in this backend: with scripted answers, or against a real LLM provider. */
import { request } from "../../shared/api";

export type RunMode = "offline" | "live";

export interface UiConfig {
  mode: { mode: RunMode };
}

export const fetchRunMode = (signal?: AbortSignal) =>
  request<UiConfig>("GET", "/api/v2/ui-config", { signal }).then((config) => config.mode.mode);
