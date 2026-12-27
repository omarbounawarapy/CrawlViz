import { useMemo, type CSSProperties } from "react";
import { formatDecimal } from "../../../shared/lib";
import sample from "./sampleData.json";
import { LLM_FILL, partFill } from "./strategyFills";
import { featureName, strategyMessages as copy } from "./strategyMessages";
import { priorityParts, rank, type StrategyWeights } from "./strategyModel";
import styles from "./StrategyRanking.module.css";

const LLM_PART = "llm";
const SMALLEST_SCALE = 1e-6;

const partName = (key: string) => (key === LLM_PART ? copy.llmScore : featureName(key));

const sumOf = (parts: { value: number }[]) => parts.reduce((total, { value }) => total + value, 0);

/** The example links with the parts that raise their priority, and what the parts are drawn in. */
function scoreLinks(weights: StrategyWeights, nlp: number, llm: number) {
  const links = sample.strategyLinks.map((link) => {
    const score = priorityParts(link, weights, nlp, llm);
    const raising = [...score.parts, { key: LLM_PART, value: score.llm }].filter(({ value }) => value > 0);
    // Depth and negative weights lower the total, so each part is lowered alike: the bar is as long as the score.
    const kept = score.total / Math.max(sumOf(raising), SMALLEST_SCALE);
    return { ...link, total: score.total, parts: raising.map(({ key, value }) => ({ key, value: value * kept })) };
  });
  const features = new Set(links.flatMap(({ parts }) => parts.map(({ key }) => key)));
  features.delete(LLM_PART);
  const legend = [
    ...[...features].map((key, index) => ({ key, fill: partFill(index) })),
    { key: LLM_PART, fill: LLM_FILL },
  ];
  return { links, legend, longest: Math.max(...links.map(({ total }) => total), SMALLEST_SCALE) };
}

export interface StrategyRankingProps {
  active: string;
  weights: StrategyWeights;
  nlp: number;
  llm: number;
}

/** The example links in the order the weights give them, each bar split into what adds up its score. */
export default function StrategyRanking({ active, weights, nlp, llm }: StrategyRankingProps) {
  const order = useMemo(() => rank(sample.strategyLinks, weights, nlp, llm), [weights, nlp, llm]);
  const { links, legend, longest } = useMemo(() => scoreLinks(weights, nlp, llm), [weights, nlp, llm]);
  const fillOf = new Map(legend.map(({ key, fill }) => [key, fill]));
  const ranked = order.flatMap((index) => links[index] ?? []);
  return (
    <>
      <ol aria-label={copy.order(active)} className={styles.links} style={{ "--rows": ranked.length } as CSSProperties}>
        {ranked.map(({ label, depth, total, parts }, place) => (
          <li key={label} className={styles.link} style={{ "--place": place } as CSSProperties}>
            <span className={styles.name}>
              {label}
              <span className={styles.depth}>{copy.depth(depth)}</span>
            </span>
            {/* The bar's name lists every part, so the split is read, not only seen (WCAG 1.1.1). */}
            <span
              role="img"
              aria-label={copy.bar(
                total,
                parts.map(({ key, value }) => ({ name: partName(key), value })),
              )}
              className={styles.bar}
            >
              {parts.map(({ key, value }) => (
                <span
                  key={key}
                  className={styles.part}
                  style={{ "--share": value / longest, "--part-fill": fillOf.get(key) } as CSSProperties}
                />
              ))}
            </span>
            <span aria-hidden="true" className={styles.total}>
              {formatDecimal(total, 1)}
            </span>
          </li>
        ))}
      </ol>
      <div aria-hidden="true" className={styles.scale}>
        <span className={styles.ends}>
          <span>0</span>
          <span>{copy.longest(longest)}</span>
        </span>
        <span className={styles.total} />
      </div>
      <ul aria-label={copy.legend} className={styles.legend}>
        {legend.map(({ key, fill }) => (
          <li key={key} className={styles.entry}>
            <span aria-hidden="true" className={styles.swatch} style={{ "--part-fill": fill } as CSSProperties} />
            {partName(key)}
          </li>
        ))}
      </ul>
    </>
  );
}
