import { useRef } from "react";
import { getTheme } from "../../../theme";
import { STRATEGIES, biases, topFiveSummary } from "./strategyModel";
import sample from "./sampleData.json";
import { nextChoice } from "../../common";

const theme = getTheme();
const { text } = theme.colors;

/**
 * The three strategies as radio cards, each with what its top five links would be. The chosen
 * one is the crawl's default strategy.
 */
export default function StrategyPicker({ priority, active, onChange }) {
  const cardRefs = useRef([]);
  const { nlp, llm } = biases(priority);
  const summaries = Object.fromEntries(
    STRATEGIES.map((s) => [
      s.key,
      topFiveSummary(sample.strategyLinks, priority?.[`${s.key}_weights`] ?? {}, nlp, llm),
    ]),
  );
  // The first strategy whose top five is the same five links, so two cards are not read as two results.
  const twinOf = (key) => {
    const mine = summaries[key].labels.join("|");
    const earlier = STRATEGIES.find((s) => s.key !== key && summaries[s.key].labels.join("|") === mine);
    return earlier && STRATEGIES.indexOf(earlier) < STRATEGIES.findIndex((s) => s.key === key) ? earlier : null;
  };
  return (
    <div
      role="radiogroup"
      aria-label="Priority strategy, which orders the queue"
      style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}
    >
      {STRATEGIES.map((s, i) => {
        const on = s.key === active;
        const top = summaries[s.key];
        return (
          <button
            key={s.key}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            ref={(el) => {
              cardRefs.current[i] = el;
            }}
            onKeyDown={(e) => {
              const n = nextChoice(e, i, STRATEGIES.length);
              if (n === null) return;
              onChange("scoring_cascade.default_priority_strategy", STRATEGIES[n].key);
              cardRefs.current[n]?.focus();
            }}
            onClick={() => onChange("scoring_cascade.default_priority_strategy", s.key)}
            style={{
              flex: "1 1 180px",
              minWidth: 0,
              textAlign: "left",
              padding: "8px 10px",
              cursor: "pointer",
              font: "inherit",
              background: on ? "color-mix(in srgb, var(--color-ink) 6%, transparent)" : "transparent",
              color: text.primary,
              border: `${on ? 2 : 1}px solid ${on ? text.primary : theme.colors.control}`,
              borderRadius: theme.radii.md,
            }}
          >
            <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>{s.title}</span>
            <span style={{ display: "block", fontSize: 13, color: text.secondary, marginTop: 2 }}>{s.blurb}</span>
            <span style={{ display: "block", fontSize: 12, color: text.muted, marginTop: 6 }}>
              Top {top.count} of the example page: {top.offTopic} off topic, average depth {top.depth}.
              {twinOf(s.key) && ` Same five links as ${twinOf(s.key).title}.`}
            </span>
            {on && (
              <span style={{ display: "block", fontSize: 12, fontWeight: 600, color: text.primary, marginTop: 4 }}>
                Default strategy
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
