import { getTheme } from "../../theme";
import { createComponentStyles } from "../../theme/components";
import { SCORE_SCALES, formatCount, formatScore } from "../../shared/lib";
import { GlossaryProvider, Term } from "../../shared/ui";
import { subhead } from "./inspectorStyles";
import { SIGNAL_DEFINITIONS, orderedSignals } from "./nlpSignals";
import Row from "./Row";

const theme = getTheme();
const S = createComponentStyles(theme);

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
    <GlossaryProvider definitions={SIGNAL_DEFINITIONS}>
      <h3 style={subhead}>NLP signals, on a scale to 100</h3>
      {signals.length === 0 ? (
        <div style={{ fontSize: theme.typography.size.xxs, color: theme.colors.text.muted, marginBottom: 12 }}>
          No sub-signal breakdown available.
        </div>
      ) : (
        signals.map(([name, value]) => {
          const pct = Math.min(100, (Math.abs(value) / maxAbs) * 100);
          const positive = value >= 0;
          return (
            <div key={name} style={S.breakdownRow}>
              <div style={S.breakdownLabel}>
                <Term term={name} />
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
              <div style={S.breakdownValue}>{formatCount(Math.round(value * SCORE_SCALES.nlp))}</div>
            </div>
          );
        })
      )}

      <div style={{ height: 1, background: theme.colors.background.border, margin: "14px 0" }} />

      <dl style={{ margin: 0 }}>
        <Row label="NLP score" value={formatScore("nlp", detail.nlp_score)} />
        <Row
          label="LLM score"
          value={
            detail.llm_score != null ? (
              formatScore("llm", detail.llm_score)
            ) : (
              <span style={{ color: theme.colors.state.label.TRUSTED }}>skipped, trusted on NLP alone</span>
            )
          }
        />
        <Row label="Final priority" value={formatScore("priority", detail.priority)} />
        <Row label="Strategy" value={detail.priority_strategy} />
      </dl>
    </GlossaryProvider>
  );
}
