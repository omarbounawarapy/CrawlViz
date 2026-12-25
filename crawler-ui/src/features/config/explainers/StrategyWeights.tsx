import { useId } from "react";
import { formatDecimal } from "../../../shared/lib";
import { Button } from "../../../shared/ui";
import { FEATURE_HINTS, featureName, strategyMessages as copy } from "./strategyMessages";
import { FEATURES, weightTotal, type StrategyKey, type StrategyWeights as Weights } from "./strategyModel";
import styles from "./StrategyWeights.module.css";

const DEPTH_PENALTY = "depth_penalty";
const LARGEST_WEIGHT = 1;
const LARGEST_DEPTH_PENALTY = 0.3;

interface WeightSliderProps {
  feature: string;
  strategy: StrategyKey;
  value: number;
  onChange: (value: number) => void;
}

function WeightSlider({ feature, strategy, value, onChange }: WeightSliderProps) {
  const hintId = useId();
  const hint = FEATURE_HINTS[feature];
  return (
    <div className={styles.weight}>
      <span>
        {featureName(feature)}
        {hint ? (
          <span id={hintId} className={styles.hint}>
            {hint}
          </span>
        ) : null}
      </span>
      <input
        type="range"
        min="0"
        max={feature === DEPTH_PENALTY ? LARGEST_DEPTH_PENALTY : LARGEST_WEIGHT}
        step="0.01"
        value={value}
        aria-label={`${strategy} ${featureName(feature)}`}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
      />
      <span aria-hidden="true" className={styles.value}>
        {formatDecimal(value, 2)}
      </span>
    </div>
  );
}

export interface StrategyWeightsProps {
  active: StrategyKey;
  weights: Weights;
  /** The strategy's default weights. */
  base: Weights;
  onChange: (path: string, value: unknown) => void;
}

/** One slider per weight of the chosen strategy, and the way back to its defaults. */
export default function StrategyWeights({ active, weights, base, onChange }: StrategyWeightsProps) {
  const path = `priority.${active}_weights`;
  const features = new Set([...FEATURES, ...Object.keys(weights)]);
  features.delete(DEPTH_PENALTY);
  const isChanged = JSON.stringify(weights) !== JSON.stringify(base);
  return (
    <details open>
      <summary className={styles.title}>{copy.weights(active)}</summary>
      <p className={styles.sum}>{copy.weightSum(weightTotal(weights))}</p>
      {[...features, DEPTH_PENALTY].map((feature) => (
        <WeightSlider
          key={feature}
          feature={feature}
          strategy={active}
          value={weights[feature] ?? 0}
          onChange={(value) => {
            onChange(path, { ...weights, [feature]: value });
          }}
        />
      ))}
      <Button
        variant="quiet"
        disabled={!isChanged}
        onClick={() => {
          onChange(path, { ...base });
        }}
      >
        {copy.reset(active)}
      </Button>
    </details>
  );
}
