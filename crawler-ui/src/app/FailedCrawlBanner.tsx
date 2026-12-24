import { useEffect } from "react";
import { fetchCrawlStatus } from "../features/crawl-session";
import { useApiResource } from "../shared/api";
import { classNames } from "../shared/ui";
import styles from "./Banners.module.css";

const STATUS_POLL_MS = 3000;

/**
 * Why the last crawl failed, in the backend's words. A crawl that ends before its live feed opens
 * sends the graph nothing, so without this strip the page would just look idle. Mount it only while
 * the feed is closed: it asks the backend every few seconds.
 */
export default function FailedCrawlBanner() {
  const { data, refetch } = useApiResource("status", fetchCrawlStatus);
  useEffect(() => {
    const id = setInterval(refetch, STATUS_POLL_MS);
    return () => {
      clearInterval(id);
    };
  }, [refetch]);

  if (!data?.last_error) return null;
  return (
    <p role="alert" className={classNames(styles.banner, styles.failure)}>
      {data.last_error.message}
    </p>
  );
}
