/**
 * The data feature's calls to the API: read-only samples of the export tables. Every read
 * takes a signal, so a newer request can cancel the one it replaces.
 */
import { request } from "../../shared/api";

export interface TableList {
  tables: string[];
}

export interface CrawlSummary {
  crawl_id: string;
  last_seen: string;
  count: number;
}

export interface CrawlList {
  crawls: CrawlSummary[];
}

export interface TableSample {
  rows: Record<string, unknown>[];
  count: number;
}

const tablePath = (table: string) => `/validation/${encodeURIComponent(table)}`;

export const fetchValidationTables = (signal?: AbortSignal) =>
  request<TableList>("GET", "/validation/tables", { signal });

export const fetchValidationCrawls = (table: string, signal?: AbortSignal) =>
  request<CrawlList>("GET", `${tablePath(table)}/crawls`, { signal });

export const fetchValidationSample = (
  table: string,
  crawlId: string | null,
  limit: number,
  offset: number,
  signal?: AbortSignal,
) => {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (crawlId) params.set("crawl_id", crawlId);
  return request<TableSample>("GET", `${tablePath(table)}/sample?${params.toString()}`, { signal });
};
