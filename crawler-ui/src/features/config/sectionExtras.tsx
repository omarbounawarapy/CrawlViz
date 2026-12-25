/**
 * The pictures and custom editors drawn beside the plain setting rows. They draw from the live
 * draft; the ones that edit a setting own its plain row.
 */
import type { ReactNode } from "react";
import { crawlSettings, type CrawlSettings } from "./crawlSettings";
import type { DraftView } from "./editor/SettingsEditor";
import CascadeFunnel from "./explainers/CascadeFunnel";
import ClusterExample from "./explainers/ClusterExample";
import ContextExample from "./explainers/ContextExample";
import CostReadout from "./explainers/CostReadout";
import ExploreLevers from "./explainers/ExploreLevers";
import FetchExplainers from "./explainers/FetchExplainers";
import PipelineFlow, { type PipelineFlowProps } from "./explainers/PipelineFlow";
import StrategyCards from "./explainers/StrategyCards";
import TopKExample from "./explainers/TopKExample";
import HeaderPresets from "./panels/HeaderPresets";
import PromptStudio from "./panels/PromptStudio";
import ProviderTable from "./panels/ProviderTable";
import QueueOrder from "./QueueOrder";
import type { SettingsValues } from "./settingsValues";

/**
 * Edited by a picture or a panel instead of a plain row. The default strategy, for one, is chosen
 * by its card, and a dropdown beside it would be a second control for one value.
 */
export const HIDDEN_PATHS = [
  "priority.aggressive_weights",
  "priority.balanced_weights",
  "priority.exploration_weights",
  "scoring_cascade.default_priority_strategy",
  "prompts.scoring_system",
  "prompts.scoring_rules",
  "prompts.strategy_contexts",
];

type Change = (path: string, value: unknown) => void;
type SettingsView = (settings: CrawlSettings) => ReactNode;

const fromDraft = (views: Record<string, SettingsView>): Record<string, DraftView> =>
  Object.fromEntries(Object.entries(views).map(([name, view]) => [name, (draft) => view(crawlSettings(draft))]));

export interface SectionExtrasContext {
  defaults: SettingsValues;
  queues: PipelineFlowProps["queues"];
  onChange: Change;
  onOpenSection: (name: string) => void;
}

/** What is drawn above the rows of a section, by its name. */
export function sectionExtras({ defaults, queues, onChange, onOpenSection }: SectionExtrasContext) {
  const builtIn = crawlSettings(defaults);
  return fromDraft({
    "Scoring cascade": ({ scoring_cascade: cascade, nlp, llm, prompts }) => (
      <>
        <CascadeFunnel cfg={cascade} />
        <CostReadout cascade={cascade} nlp={nlp} llm={llm} prompts={prompts} />
        <QueueOrder
          strategy={cascade.default_priority_strategy}
          onOpenPriority={() => {
            onOpenSection("Priority");
          }}
        />
        <ExploreLevers onOpen={onOpenSection} />
      </>
    ),
    LLM: ({ scoring_cascade: cascade, nlp, llm, prompts }) => (
      <CostReadout cascade={cascade} nlp={nlp} llm={llm} prompts={prompts} priced />
    ),
    Fetch: ({ fetch, pipelines, retries }) => (
      <FetchExplainers
        cfg={fetch}
        workers={pipelines.fetch?.workers ?? 1}
        maxRetries={retries.max_request_retries}
        onChange={onChange}
      />
    ),
    Pipelines: ({ pipelines, export: { batch_size: batchSize } }) => (
      <PipelineFlow pipelines={pipelines} batchSize={batchSize} queues={queues} />
    ),
    Providers: ({ providers }) => <ProviderTable endpoints={providers.endpoints} />,
    Prompts: ({ prompts }) => <PromptStudio prompts={prompts} defaults={builtIn.prompts} onChange={onChange} />,
    Priority: ({ priority, scoring_cascade: cascade }) => (
      <StrategyCards
        priority={priority}
        defaults={builtIn.priority}
        defaultStrategy={cascade.default_priority_strategy}
        onChange={onChange}
      />
    ),
  });
}

/** What is drawn under the row of a setting, by its path. */
export const fieldExtras = (onChange: Change): Record<string, DraftView> => ({
  "fetch.respect_robots": ({ fetch }) => (
    <HeaderPresets
      fetch={fetch as SettingsValues}
      onApply={(values) => {
        for (const [name, value] of Object.entries(values)) onChange(`fetch.${name}`, value);
      }}
    />
  ),
  ...fromDraft({
    "nlp.target_top_k": ({ nlp }) => <TopKExample k={nlp.target_top_k} />,
    "nlp.cluster_min_samples": ({ nlp }) => (
      <ClusterExample eps={nlp.cluster_eps} minSamples={nlp.cluster_min_samples} />
    ),
    "nlp.link_context_length": ({ nlp }) => <ContextExample length={nlp.link_context_length} />,
  }),
});
