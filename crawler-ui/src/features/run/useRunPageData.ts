import { useEffect, useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { takeRunHandover } from "../blueprints";
import { fetchBlueprints, fetchCrawlStatus, fetchTemplate, type BlueprintSummary, type CrawlStatus } from "./api";
import { rememberBlueprint, rememberedBlueprint } from "./rememberedBlueprint";
import type { RunBlueprint } from "./runBlueprint";

// How often the page asks the backend whether a crawl runs; the live stream covers the gap.
const STATUS_POLL_MS = 3000;

export interface RunPageData {
  blueprints: BlueprintSummary[];
  blueprintsError: Error | null;
  /** The chosen blueprint's file; empty while there is none. */
  selected: string;
  setSelected: (file: string) => void;
  blueprint: RunBlueprint | null;
  status: CrawlStatus | null;
  refetchStatus: () => void;
}

/**
 * The run page's server data: the blueprint list, the chosen blueprint and the crawl status
 * (polled). Every load is cancelled when the page unmounts, so no reply sets state after it.
 */
export function useRunPageData(): RunPageData {
  const list = useApiResource("blueprints", fetchBlueprints);
  const status = useApiResource("status", fetchCrawlStatus);
  const [chosen, setChosen] = useState<string | null>(null);
  const [handover] = useState(takeRunHandover);
  const [remembered] = useState(rememberedBlueprint);

  const blueprints = useMemo(() => list.data?.blueprints ?? [], [list.data]);
  const isListed = (file: string | null) => blueprints.some((entry) => entry.file === file);
  const selected = chosen ?? [handover, remembered].find(isListed) ?? blueprints[0]?.file ?? "";
  const template = useApiResource(selected || null, (signal) => fetchTemplate(selected, signal));

  const setSelected = (file: string) => {
    setChosen(file);
    rememberBlueprint(file);
  };

  const { refetch: refetchStatus } = status;
  useEffect(() => {
    const id = setInterval(refetchStatus, STATUS_POLL_MS);
    return () => {
      clearInterval(id);
    };
  }, [refetchStatus]);

  const loaded = selected && !template.error ? template.data : undefined;
  return {
    blueprints,
    blueprintsError: list.error,
    selected,
    setSelected,
    blueprint: loaded ? (loaded.content ?? loaded) : null,
    status: status.data ?? null,
    refetchStatus,
  };
}
