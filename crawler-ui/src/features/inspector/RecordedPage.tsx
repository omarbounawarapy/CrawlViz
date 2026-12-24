import type { ReactNode } from "react";
import { useApiResource } from "../../shared/api";
import { Button } from "../../shared/ui";
import { recordMessages as copy } from "./messages";
import type { CrawlSource, PageRef } from "./pageRecord";
import styles from "./WhyTab.module.css";

export interface RecordedPageProps<T> {
  page: PageRef;
  source: CrawlSource;
  load: (runId: string | null, page: PageRef, signal: AbortSignal) => Promise<T | null>;
  /** Changes when a running crawl has more to say about the page, so it is read again. */
  revision?: string;
  children: (record: T) => ReactNode;
}

/** Loads what the run recorded about a page, and says so when it cannot. */
export function RecordedPage<T>({ page, source, load, revision = "", children }: RecordedPageProps<T>) {
  const runId = source.kind === "recorded" ? source.runId : null;
  const key = source.kind === "sample" ? null : JSON.stringify([runId, page.node_id, page.url, revision]);
  const { data, error, loading, refetch } = useApiResource(key, (signal) => load(runId, page, signal));

  if (source.kind === "sample") return <p className={styles.text}>{copy.sample}</p>;
  if (loading) {
    return (
      <p role="status" className={styles.text}>
        {copy.loading}
      </p>
    );
  }
  if (error) {
    return (
      <div role="alert" className={styles.text}>
        <p>{copy.failed(error.message)}</p>
        <Button onClick={refetch}>{copy.retry}</Button>
      </div>
    );
  }
  if (!data) return <p className={styles.text}>{copy.otherCrawl}</p>;
  return <div className={styles.text}>{children(data)}</div>;
}
