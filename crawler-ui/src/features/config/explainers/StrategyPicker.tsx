import { useRef } from "react";
import { nextChoice } from "../../common";
import type { PrioritySettings } from "../crawlSettings";
import sample from "./sampleData.json";
import { strategyMessages as copy } from "./strategyMessages";
import { biases, STRATEGIES, topFiveSummary, type StrategyKey } from "./strategyModel";
import styles from "./StrategyPicker.module.css";

const DEFAULT_STRATEGY = "scoring_cascade.default_priority_strategy";

export interface StrategyPickerProps {
  priority: PrioritySettings;
  active: StrategyKey;
  onChange: (path: string, value: unknown) => void;
}

/** Each strategy with what its top five links on the example page would be. */
function describeStrategies(priority: PrioritySettings) {
  const { nlp, llm } = biases(priority);
  const described = STRATEGIES.map((strategy) => {
    const top = topFiveSummary(sample.strategyLinks, priority[`${strategy.key}_weights`], nlp, llm);
    return { ...strategy, top, links: top.labels.join("|") };
  });
  // An earlier strategy with the same five links is named, so two cards are not read as two results.
  return described.map((strategy, index) => ({
    ...strategy,
    twin: described.slice(0, index).find(({ links }) => links === strategy.links)?.title,
  }));
}

/** The strategies as radio cards. The chosen one is the crawl's default strategy. */
export default function StrategyPicker({ priority, active, onChange }: StrategyPickerProps) {
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="radiogroup" aria-label={copy.choice} className={styles.cards}>
      {describeStrategies(priority).map(({ key, title, blurb, top, twin }, index) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={key === active}
          tabIndex={key === active ? 0 : -1}
          ref={(card) => {
            cards.current[index] = card;
          }}
          className={styles.card}
          onClick={() => {
            onChange(DEFAULT_STRATEGY, key);
          }}
          onKeyDown={(event) => {
            const next = nextChoice(event, index, STRATEGIES.length);
            if (next === null) return;
            onChange(DEFAULT_STRATEGY, STRATEGIES[next]?.key);
            cards.current[next]?.focus();
          }}
        >
          <span className={styles.title}>{title}</span>
          <span className={styles.blurb}>{blurb}</span>
          <span className={styles.top}>
            {copy.topFive(top.count, top.offTopic, top.depth)}
            {twin ? copy.twin(twin) : null}
          </span>
          {key === active ? <span className={styles.default}>{copy.isDefault}</span> : null}
        </button>
      ))}
    </div>
  );
}
