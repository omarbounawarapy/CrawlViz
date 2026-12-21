import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { fetchCrawlStatus, fetchTemplate, fetchTemplates } from "./api";

// How often the page asks the backend whether a crawl runs; the live stream covers the gap.
const STATUS_POLL_MS = 3000;
// Blueprints hand over "run this one" through sessionStorage.
const HANDOVER_KEY = "crawlviz.run.blueprint";

function takeHandover() {
  try {
    const wanted = sessionStorage.getItem(HANDOVER_KEY);
    sessionStorage.removeItem(HANDOVER_KEY);
    return wanted;
  } catch {
    return null; // storage unavailable
  }
}

/**
 * The run page's server data: the blueprint list, the chosen blueprint and the crawl status
 * (polled). Every load is cancelled when the page unmounts, so no reply sets state after it.
 */
export default function useRunPageData() {
  const templates = useApiResource("templates", fetchTemplates);
  const status = useApiResource("status", fetchCrawlStatus);
  const [chosen, setChosen] = useState(null);
  const [handover] = useState(takeHandover);

  const names = useMemo(() => templates.data?.templates ?? [], [templates.data]);
  const fallback = names.includes(handover) ? handover : (names[0] ?? "");
  const selected = chosen ?? fallback;
  const template = useApiResource(selected || null, (signal) => fetchTemplate(selected, signal));

  const { refetch: refetchStatus } = status;
  useEffect(() => {
    const id = setInterval(refetchStatus, STATUS_POLL_MS);
    return () => clearInterval(id);
  }, [refetchStatus]);

  const blueprint = template.error ? null : (template.data?.content ?? template.data ?? null);
  return {
    templates: names,
    templatesError: templates.error,
    selected,
    setSelected: setChosen,
    blueprint: selected ? blueprint : null,
    status: status.data ?? null,
    refetchStatus,
  };
}
