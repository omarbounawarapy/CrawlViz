/** The calls that read and change the settings of the running crawl. */
import { request } from "../../shared/api";

/** Settings as nested sections of values. */
export type SettingsValues = Record<string, unknown>;

export interface SettingChange {
  path: string;
  old: number;
  new: number;
  unit: string;
}

export interface ChangeSettingsReply {
  changes: SettingChange[];
  persisted: boolean;
}

export interface CrawlSettings {
  crawlId: string;
  values: SettingsValues;
}

const settingsPath = (crawlId: string) => `/api/v2/crawls/${encodeURIComponent(crawlId)}/settings`;

/** The settings the running crawl can take now, with the values it has; null when no crawl runs. */
export async function fetchCrawlSettings(signal?: AbortSignal): Promise<CrawlSettings | null> {
  const options = signal ? { signal } : {};
  const { state, crawl_id: crawlId } = await request<{ state: string; crawl_id: string | null }>(
    "GET",
    "/api/v2/status",
    options,
  );
  if (state !== "running" || crawlId === null) return null;
  const { values } = await request<{ values: SettingsValues }>("GET", settingsPath(crawlId), options);
  return { crawlId, values };
}

/** Changes settings of the running crawl; with `persist` they are saved for later crawls too. */
export const changeCrawlSettings = (crawlId: string, values: SettingsValues, persist: boolean) =>
  request<ChangeSettingsReply>("PATCH", settingsPath(crawlId), { body: { values, persist } });
