import { useEffect, useState } from "react";
import { failureText } from "../../../shared/api";
import { previewPrompt, type PromptPreview } from "../api";
import type { PromptSettings } from "../crawlSettings";
import sample from "../explainers/sampleData.json";

const TYPING_PAUSE_MS = 250;

export interface PromptPreviewState {
  /** The last prompt the backend put together. */
  preview: PromptPreview | null;
  /** Why the last try failed, or null. */
  problem: string | null;
}

/** The prompt as the backend puts it together from the draft, asked for again after a pause in typing. */
export function usePromptPreview(prompts: PromptSettings, strategy: string): PromptPreviewState {
  const [state, setState] = useState<PromptPreviewState>({ preview: null, problem: null });
  const { scoring_system, scoring_rules, strategy_contexts } = prompts;
  useEffect(() => {
    let isCurrent = true;
    const show = (next: PromptPreviewState) => {
      if (isCurrent) setState(next);
    };
    const timer = setTimeout(() => {
      const { topic: target } = sample.strategyTarget;
      previewPrompt({ target, strategy, scoring_system, scoring_rules, strategy_contexts }).then(
        (preview) => {
          show({ preview, problem: null });
        },
        (failure: unknown) => {
          show({ preview: null, problem: failureText(failure) });
        },
      );
    }, TYPING_PAUSE_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [scoring_system, scoring_rules, strategy_contexts, strategy]);
  return state;
}
