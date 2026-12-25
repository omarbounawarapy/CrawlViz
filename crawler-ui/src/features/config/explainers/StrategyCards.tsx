import { useMemo } from "react";
import { getTheme } from "../../../theme";
import ExplainerFrame from "./ExplainerFrame";
import sample from "./sampleData.json";
import StrategyPicker from "./StrategyPicker";
import StrategyRanking from "./StrategyRanking";
import StrategyWeights from "./StrategyWeights";
import { STRATEGIES, biases } from "./strategyModel";

const theme = getTheme();
const { text } = theme.colors;

/**
 * The three priority strategies as cards. The chosen card is the crawl's default strategy
 * (scoring_cascade.default_priority_strategy) and ranks the same eight example links with its
 * own weights, drawn as stacked contributions; editing a weight re-sorts the list.
 */
export default function StrategyCards({ priority, defaults, defaultStrategy, onChange }) {
  const active = STRATEGIES.some((s) => s.key === defaultStrategy) ? defaultStrategy : "balanced";
  const weights = useMemo(() => priority?.[`${active}_weights`] ?? {}, [priority, active]);
  const base = defaults?.[`${active}_weights`] ?? {};
  const { nlp, llm } = biases(priority);

  return (
    <ExplainerFrame
      title="Priority strategies"
      summary="Higher is crawled sooner. Bars add up the parts of each link's score."
    >
      <StrategyPicker priority={priority} active={active} onChange={onChange} />

      <p style={{ fontSize: 13, color: text.secondary, margin: "0 0 8px" }}>
        {sample.strategyTarget.note} Eight links found on one page, ranked by the {active} strategy. Click a card to
        make it the default for crawls that do not choose one.
      </p>
      <p style={{ fontSize: 12, color: text.muted, margin: "0 0 6px" }}>
        Bar length: priority score, split into the parts that add it up. The number on the right is the total (higher is
        crawled sooner).
      </p>
      <StrategyRanking active={active} weights={weights} nlp={nlp} llm={llm} />
      <StrategyWeights active={active} weights={weights} base={base} onChange={onChange} />
    </ExplainerFrame>
  );
}
