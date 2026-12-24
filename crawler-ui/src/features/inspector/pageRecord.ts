/** What a run recorded about one page, read from the runs API. */
import { request } from "../../shared/api";

/** Where the crawl on screen comes from: the backend's crawl, a recorded run or the sample. */
export type CrawlSource = { kind: "live" } | { kind: "recorded"; runId: string } | { kind: "sample" };

export interface PageRef {
  node_id: string;
  url: string;
}

const fetchCurrentRunId = (signal: AbortSignal) =>
  request<{ crawl_id: string | null }>("GET", "/api/v2/status", { signal }).then((status) => status.crawl_id);

/**
 * One record of a page in a recorded run, or in the live crawl when `runId` is null.
 * Null when the backend no longer has the crawl on screen: it was restarted, or runs another.
 */
export async function fetchPageRecord<T extends PageRef>(
  record: "explanation" | "skipped-links",
  runId: string | null,
  page: PageRef,
  signal: AbortSignal,
): Promise<T | null> {
  const id = runId ?? (await fetchCurrentRunId(signal));
  if (id === null) return null;
  const path = `/api/v2/runs/${encodeURIComponent(id)}/nodes/${encodeURIComponent(page.node_id)}/${record}`;
  const reply = await request<T>("GET", path, { signal });
  // Page ids start at 0 in every crawl, so the address tells whether it is the same crawl.
  return reply.url === page.url ? reply : null;
}
