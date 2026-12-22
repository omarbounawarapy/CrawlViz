import { getTheme } from "../../../theme";
import { FEATURES, weightTotal } from "./strategyModel";
import { Button } from "../../common";
import { formatDecimal } from "../../../shared/lib";

const theme = getTheme();
const { text } = theme.colors;

// What each weight measures, in the words the card shows under its name. Matches the features
// in nlp/feature_extractor.py; a feature without a line here is shown by its name alone.
const FEATURE_HINT = {
  target_similarity: "How close the link is to the topic's reference texts",
  novelty_injection: "How unlike the pages already seen it is",
  coverage_gap: "Close to the topic, in a region the crawl has barely covered",
  contextual_consistency: "Whether the text around the link matches the page it sits on",
  lexical_overlap: "Words shared by the link's anchor text and the page that linked to it",
  cluster_distance: "How far it is from the nearest cluster of pages seen so far",
  semantic_delta: "How far its meaning moves from the page that linked to it",
  region_density: "How many pages already seen lie close to it",
  anchor_similarity: "How close its anchor text is to the topic",
  parent_relevance: "How relevant the page that linked to it was",
  boilerplate_score: "How much it looks like site furniture (contact, privacy, copyright)",
  depth_penalty: "Subtracted for each level of depth",
};

/** One slider per weight of the chosen strategy, and the way back to its defaults. */
export default function StrategyWeights({ active, weights, base, onChange }) {
  const keys = [...new Set([...FEATURES, ...Object.keys(weights)])].filter((k) => k !== "depth_penalty");
  const set = (key, v) => onChange(`priority.${active}_weights`, { ...weights, [key]: v });
  const modified = JSON.stringify(weights) !== JSON.stringify(base);

  return (
    <details open>
      <summary style={{ fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 6 }}>
        Weights of the {active} strategy
      </summary>
      <p style={{ fontSize: 13, color: text.secondary, margin: "0 0 6px", maxWidth: "60ch" }}>
        The weights add up to {formatDecimal(weightTotal(weights), 2)}. They are not divided by that total, so a bigger
        total lifts the NLP part of every link's priority; the NLP share above scales it.
      </p>
      {[...keys, "depth_penalty"].map((k) => {
        const v = weights[k] ?? 0;
        return (
          <div
            key={k}
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 240px) minmax(80px, 1fr) 48px",
              alignItems: "center",
              gap: 10,
              padding: "3px 0",
            }}
          >
            <span style={{ fontSize: 13 }}>
              {k.replace(/_/g, " ")}
              {FEATURE_HINT[k] && (
                <span id={`sc-w-${k}-hint`} style={{ display: "block", fontSize: 12, color: text.muted }}>
                  {FEATURE_HINT[k]}
                </span>
              )}
            </span>
            <input
              type="range"
              min="0"
              max={k === "depth_penalty" ? 0.3 : 1}
              step="0.01"
              value={v}
              aria-label={`${active} ${k.replace(/_/g, " ")}`}
              aria-describedby={FEATURE_HINT[k] ? `sc-w-${k}-hint` : undefined}
              onChange={(e) => set(k, Number(e.target.value))}
            />
            <span
              aria-hidden="true"
              style={{ fontSize: 13, fontVariantNumeric: "tabular-nums", color: text.secondary }}
            >
              {formatDecimal(v, 2)}
            </span>
          </div>
        );
      })}
      <Button
        variant="quiet"
        style={{ padding: 0, marginTop: 6 }}
        disabled={!modified}
        onClick={() => onChange(`priority.${active}_weights`, { ...base })}
      >
        Reset {active} to default
      </Button>
    </details>
  );
}
