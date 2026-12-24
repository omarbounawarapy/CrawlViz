/** How crawls run in this backend: with scripted answers, or against a real LLM provider. */
import { request } from "../../shared/api";

export type RunMode = "offline" | "live" | "cached";

export interface UiConfig {
  mode: { mode: RunMode };
}

export const fetchRunMode = (signal?: AbortSignal) =>
  request<UiConfig>("GET", "/api/v2/ui-config", { signal }).then((config) => config.mode.mode);

/** How the current crawl runs, which a crawl on recorded answers does not share with the backend. */
export const fetchCrawlMode = async (signal?: AbortSignal): Promise<RunMode> => {
  const { run_mode: mode } = await request<{ run_mode: RunMode | null }>("GET", "/api/v2/status", { signal });
  return mode ?? fetchRunMode(signal);
};
