import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { takeRunHandover } from "../blueprints";
import { fetchBlueprints, fetchCrawlStatus, fetchTemplate } from "./api";
import { rememberBlueprint, rememberedBlueprint } from "./rememberedBlueprint";

// How often the page asks the backend whether a crawl runs; the live stream covers the gap.
const STATUS_POLL_MS = 3000;

/**
 * The run page's server data: the blueprint list, the chosen blueprint and the crawl status
 * (polled). Every load is cancelled when the page unmounts, so no reply sets state after it.
 */
export default function useRunPageData() {
  const templates = useApiResource("blueprints", fetchBlueprints);
  const status = useApiResource("status", fetchCrawlStatus);
  const [chosen, setChosen] = useState(null);
  const [handover] = useState(takeRunHandover);

  const blueprints = useMemo(() => templates.data?.blueprints ?? [], [templates.data]);
  const [remembered] = useState(rememberedBlueprint);
  const isListed = (file) => blueprints.some((entry) => entry.file === file);
  const fallback = [handover, remembered].find(isListed) ?? blueprints[0]?.file ?? "";
  const selected = chosen ?? fallback;
  const template = useApiResource(selected || null, (signal) => fetchTemplate(selected, signal));

  const setSelected = (file) => {
    setChosen(file);
    rememberBlueprint(file);
  };

  const { refetch: refetchStatus } = status;
  useEffect(() => {
    const id = setInterval(refetchStatus, STATUS_POLL_MS);
    return () => clearInterval(id);
  }, [refetchStatus]);

  const blueprint = template.error ? null : (template.data?.content ?? template.data ?? null);
  return {
    blueprints,
    templatesError: templates.error,
    selected,
    setSelected,
    blueprint: selected ? blueprint : null,
    status: status.data ?? null,
    refetchStatus,
  };
}
