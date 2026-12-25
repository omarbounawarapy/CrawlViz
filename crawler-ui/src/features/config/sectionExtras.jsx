/**
 * The explainers and custom editors drawn beside the plain setting rows. They draw from the live
 * draft; the ones that edit a field own its plain row.
 */
import { getTheme } from "../../theme";
import { Button } from "../../shared/ui";
import HeaderPresets from "./panels/HeaderPresets";
import PromptStudio from "./panels/PromptStudio";
import ProviderTable from "./panels/ProviderTable";
import CascadeFunnel from "./explainers/CascadeFunnel";
import ClusterExample from "./explainers/ClusterExample";
import ContextExample from "./explainers/ContextExample";
import CostReadout from "./explainers/CostReadout";
import ExploreLevers from "./explainers/ExploreLevers";
import FetchExplainers from "./explainers/FetchExplainers";
import PipelineFlow from "./explainers/PipelineFlow";
import StrategyCards from "./explainers/StrategyCards";
import TopKExample from "./explainers/TopKExample";

const theme = getTheme();

/** Section name -> what is drawn above its rows, given the draft. */
export const sectionExtras = ({ defaults, queues, onChange, onOpenSection }) => ({
  "Scoring cascade": (d) => (
    <>
      <CascadeFunnel cfg={d.scoring_cascade} />
      <CostReadout cascade={d.scoring_cascade} nlp={d.nlp} llm={d.llm} prompts={d.prompts} />
      <p style={{ fontSize: 13, color: theme.colors.text.secondary, margin: "0 0 12px", maxWidth: "62ch" }}>
        Queue order when a blueprint picks no strategy:{" "}
        <strong style={{ color: theme.colors.text.primary }}>{d.scoring_cascade.default_priority_strategy}</strong>. It
        is chosen with the cards on the Priority page.{" "}
        <Button variant="quiet" style={{ padding: 0 }} onClick={() => onOpenSection("Priority")}>
          Open Priority
        </Button>
      </p>
      <ExploreLevers onOpen={onOpenSection} />
    </>
  ),
  LLM: (d) => <CostReadout cascade={d.scoring_cascade} nlp={d.nlp} llm={d.llm} prompts={d.prompts} priced />,
  Fetch: (d) => (
    <FetchExplainers
      cfg={d.fetch}
      workers={d.pipelines.fetch.workers}
      maxRetries={d.retries.max_request_retries}
      onChange={onChange}
    />
  ),
  Pipelines: (d) => <PipelineFlow pipelines={d.pipelines} batchSize={d.export.batch_size} queues={queues} />,
  Providers: (d) => <ProviderTable endpoints={d.providers.endpoints} />,
  Prompts: (d) => <PromptStudio prompts={d.prompts} defaults={defaults?.prompts ?? d.prompts} onChange={onChange} />,
  Priority: (d) => (
    <StrategyCards
      priority={d.priority}
      defaults={defaults?.priority ?? d.priority}
      defaultStrategy={d.scoring_cascade.default_priority_strategy}
      onChange={onChange}
    />
  ),
});

/** Setting path -> what is drawn beside its row, given the draft. */
export const fieldExtras = ({ onChange }) => {
  const applyHeaders = (values) => Object.entries(values).forEach(([k, v]) => onChange(`fetch.${k}`, v));
  return {
    "fetch.respect_robots": (d) => <HeaderPresets fetch={d.fetch} onApply={applyHeaders} />,
    "nlp.target_top_k": (d) => <TopKExample k={d.nlp.target_top_k} />,
    "nlp.cluster_min_samples": (d) => <ClusterExample eps={d.nlp.cluster_eps} minSamples={d.nlp.cluster_min_samples} />,
    "nlp.link_context_length": (d) => <ContextExample length={d.nlp.link_context_length} />,
  };
};
