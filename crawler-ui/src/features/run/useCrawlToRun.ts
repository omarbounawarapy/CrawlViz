import { useCallback, useState } from "react";
import { useApiResource } from "../../shared/api";
import { fetchRunMode, type RunMode } from "../run-mode";
import { fetchRunInputs, rerunCrawl, runName, type LlmAnswers, type RunSummary } from "../runs";
import { startCrawl, type CrawlToCheck } from "./api";
import type { RunBlueprint } from "./runBlueprint";
import type { RunPageData } from "./useRunPageData";

type Patch = Record<string, unknown>;
const NO_CHANGES: Patch = Object.freeze({});

/** The settings changed for this one run. */
function useRunSettings(runId: string) {
  // The settings panel reports the changes after it has drawn. Until it has done so for this very
  // run, a start would leave out the settings the run was recorded with, or send another run's.
  const [reported, setReported] = useState<{ runId: string | null; patch: Patch }>({ runId: null, patch: NO_CHANGES });
  const onPatch = useCallback(
    (patch: Patch) => {
      setReported({ runId, patch });
    },
    [runId],
  );
  const known = reported.runId === runId;
  return { known, overrides: known ? reported.patch : NO_CHANGES, onPatch };
}

/**
 * The crawl the page is about to start: the chosen blueprint file, or `repeat`, a recorded run to
 * start again with changes.
 */
export function useCrawlToRun(repeat: RunSummary | null, { blueprint: chosen, selected }: RunPageData) {
  const repeatId = repeat?.run_id ?? "";
  const inputs = useApiResource(repeatId ? `inputs:${repeatId}` : null, (signal) => fetchRunInputs(repeatId, signal));
  const recorded = repeat ? inputs.data : undefined;
  const { known, overrides, onPatch } = useRunSettings(repeatId);

  const backendMode = useApiResource("run-mode", fetchRunMode).data;
  // The answers chosen for one run are not kept for the next one that is opened here.
  const [chosenAnswers, setChosenAnswers] = useState<{ runId: string; value: LlmAnswers } | null>(null);
  const reusableAnswers = backendMode === "live" ? (recorded?.recorded_answers ?? 0) : 0;
  const answers = reusableAnswers > 0 && chosenAnswers?.runId === repeatId ? chosenAnswers.value : "ask_model";
  const mode: RunMode | undefined = answers === "ask_model" ? backendMode : "cached";

  const blueprint: RunBlueprint | null = repeat ? (recorded?.blueprint ?? null) : chosen;
  const isChosen = repeat ? recorded !== undefined : selected !== "";
  const toCheck: CrawlToCheck = repeat
    ? { run_id: repeatId, llm_answers: answers, overrides }
    : { blueprint_file: selected, overrides };
  return {
    name: repeat ? runName(repeat) : selected,
    blueprint,
    mode,
    /** What a recorded run was started with; undefined for a blueprint file and until it has loaded. */
    recorded,
    loadError: inputs.error,
    overrides,
    onPatch,
    /** Identifies the run the settings panel belongs to. */
    settingsKey: repeatId,
    ready: known && isChosen,
    toCheck: known && (repeat !== null || isChosen) ? toCheck : null,
    /** Prompts of the repeated run that have an answer this crawl could reuse. */
    reusableAnswers,
    answers,
    chooseAnswers: (value: LlmAnswers) => {
      setChosenAnswers({ runId: repeatId, value });
    },
    start: () => (repeat ? rerunCrawl(repeatId, overrides, answers) : startCrawl(selected, overrides)),
  };
}
