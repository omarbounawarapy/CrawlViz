import { useEffect, useState } from "react";
import { fetchCrawlStatus } from "../features/crawl-session";
import { API_STATUS_EVENT } from "../shared/api";

const RETRY_INTERVAL_MS = 3000;

/**
 * Whether the last request failed to reach the backend. While it did, this asks again every few
 * seconds: the first reply clears the warning and reloads whatever failed (`useApiResource`).
 */
export default function useApiDown(): boolean {
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    const onStatus = (event: Event) => {
      setApiDown(!(event as CustomEvent<{ reachable: boolean }>).detail.reachable);
    };
    window.addEventListener(API_STATUS_EVENT, onStatus);
    return () => {
      window.removeEventListener(API_STATUS_EVENT, onStatus);
    };
  }, []);

  useEffect(() => {
    if (!apiDown) return undefined;
    // The API client announces the outcome, so neither the reply nor the failure is used here.
    const id = setInterval(() => {
      fetchCrawlStatus().catch(() => undefined);
    }, RETRY_INTERVAL_MS);
    return () => {
      clearInterval(id);
    };
  }, [apiDown]);

  return apiDown;
}
