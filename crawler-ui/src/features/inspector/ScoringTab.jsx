import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { MISSING, formatDecimal } from "../../shared/lib";
import { subhead } from "./inspectorStyles";
import Row from "./Row";

const theme = getTheme();
const S = createComponentStyles(theme);

// Every named sub-signal the cascade's NLP stage can produce (see
// nlp/feature_extractor.py FeatureExtractor.extract_all / traceability's
// NLP_SimilarityScored) -- fixed order so the breakdown reads the same way
// for every node instead of reshuffling by whatever keys happened to be present.
const NLP_SIGNAL_ORDER = [
  "target_similarity",
  "contextual_consistency",
  "novelty_injection",
  "region_density",
  "cluster_distance",
  "coverage_gap",
  "lexical_overlap",
  "semantic_delta",
];

function orderedSignals(breakdown) {
  if (!breakdown) return [];
  const known = NLP_SIGNAL_ORDER.filter((k) => k in breakdown).map((k) => [k, breakdown[k]]);
  const rest = Object.entries(breakdown).filter(([k]) => !NLP_SIGNAL_ORDER.includes(k));
  return [...known, ...rest];
}

export default function ScoringTab({ detail }) {
  if (!detail) {
    return (
      <div style={S.emptyState}>
        <div>No cascade scoring recorded for this node.</div>
        <div style={{ fontSize: theme.typography.size.xxs }}>
          This is normal for a seed URL. Seeds enter the graph directly, without going through the scoring cascade.
        </div>
      </div>
    );
  }

  const signals = orderedSignals(detail.nlp_breakdown);
  const maxAbs = Math.max(0.001, ...signals.map(([, v]) => Math.abs(v)));

  return (
    <div>
      <h3 style={subhead}>NLP breakdown</h3>
      {signals.length === 0 ? (
        <div style={{ fontSize: theme.typography.size.xxs, color: theme.colors.text.muted, marginBottom: 12 }}>
          No sub-signal breakdown available.
        </div>
      ) : (
        signals.map(([key, value]) => {
          const pct = Math.min(100, (Math.abs(value) / maxAbs) * 100);
          const positive = value >= 0;
          return (
            <div key={key} style={S.breakdownRow}>
              <div style={S.breakdownLabel} title={key}>
                {key.replace(/_/g, " ")}
              </div>
              <div style={S.breakdownBarTrack} aria-hidden="true">
                <div
                  style={S.breakdownBarFill(
                    `${pct}%`,
                    positive
                      ? theme.colors.text.primary
                      : `repeating-linear-gradient(45deg, ${theme.colors.text.secondary} 0 2px, transparent 2px 5px)`,
                  )}
                />
              </div>
              <div style={S.breakdownValue}>{formatDecimal(value, 2)}</div>
            </div>
          );
        })
      )}

      <div style={{ height: 1, background: theme.colors.background.border, margin: "14px 0" }} />

      <dl style={{ margin: 0 }}>
        <Row
          label="NLP score"
          value={typeof detail.nlp_score === "number" ? formatDecimal(detail.nlp_score, 3) : MISSING}
        />
        <Row
          label="LLM score"
          value={
            detail.llm_score != null ? (
              detail.llm_score
            ) : (
              <span style={{ color: theme.colors.state.label.TRUSTED }}>skipped, trusted on NLP alone</span>
            )
          }
        />
        <Row
          label="Final priority"
          value={typeof detail.priority === "number" ? formatDecimal(detail.priority, 3) : MISSING}
        />
        <Row label="Strategy" value={detail.priority_strategy} />
      </dl>
    </div>
  );
}
