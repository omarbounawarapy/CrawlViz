import type { PrioritySettings } from "../crawlSettings";
import ExplainerFrame, { PictureNote } from "./ExplainerFrame";
import sample from "./sampleData.json";
import { strategyMessages as copy } from "./strategyMessages";
import { biases, STRATEGIES } from "./strategyModel";
import StrategyPicker from "./StrategyPicker";
import StrategyRanking from "./StrategyRanking";
import StrategyWeights from "./StrategyWeights";

export interface StrategyCardsProps {
  priority: PrioritySettings;
  defaults: PrioritySettings;
  /** The strategy of a crawl that chooses none. */
  defaultStrategy?: string;
  onChange: (path: string, value: unknown) => void;
}

/**
 * The priority strategies as cards. The chosen card is the crawl's default strategy
 * (scoring_cascade.default_priority_strategy) and ranks the same example links with its own
 * weights, drawn as stacked contributions; editing a weight re-sorts the list.
 */
export default function StrategyCards({ priority, defaults, defaultStrategy, onChange }: StrategyCardsProps) {
  const active = STRATEGIES.find(({ key }) => key === defaultStrategy)?.key ?? "balanced";
  const weights = priority[`${active}_weights`];
  const { nlp, llm } = biases(priority);
  return (
    <ExplainerFrame isExample title={copy.title} summary={copy.summary}>
      <StrategyPicker priority={priority} active={active} onChange={onChange} />
      <PictureNote>{copy.ranked(sample.strategyTarget.note, sample.strategyLinks.length, active)}</PictureNote>
      <PictureNote>{copy.bars}</PictureNote>
      <StrategyRanking active={active} weights={weights} nlp={nlp} llm={llm} />
      <StrategyWeights active={active} weights={weights} base={defaults[`${active}_weights`]} onChange={onChange} />
    </ExplainerFrame>
  );
}
