import type { NodeDetailRecord } from "../../../../docs/crawl_messages";
import { formatCount, formatScore, SCORE_SCALES } from "../../shared/lib";
import { GlossaryProvider, MeasureBar, Term } from "../../shared/ui";
import { SIGNAL_DEFINITIONS, orderedSignals } from "./nlpSignals";
import { scoringTabMessages as copy } from "./panelMessages";
import Row from "./Row";
import styles from "./tabs.module.css";

/** The full bar when every signal is about zero, so that rounding noise is not drawn as a long bar. */
const SMALLEST_FULL_BAR = 0.001;

function Signals({ breakdown }: { breakdown: NodeDetailRecord["nlp_breakdown"] }) {
  const signals = orderedSignals(breakdown);
  if (signals.length === 0) return <p className={styles.note}>{copy.noSignals}</p>;
  const strongest = Math.max(SMALLEST_FULL_BAR, ...signals.map(([, value]) => Math.abs(value)));
  return signals.map(([name, value]) => (
    <MeasureBar
      key={name}
      label={<Term term={name} />}
      value={formatCount(Math.round(value * SCORE_SCALES.nlp))}
      share={Math.abs(value) / strongest}
      hatched={value < 0}
    />
  ));
}

/** The figures behind the page's place in the queue. */
export default function ScoringTab({ detail }: { detail: NodeDetailRecord | undefined }) {
  if (!detail) {
    return (
      <>
        <p className={styles.note}>{copy.notScored}</p>
        <p className={styles.note}>{copy.seedsAreNotScored}</p>
      </>
    );
  }
  return (
    <GlossaryProvider definitions={SIGNAL_DEFINITIONS}>
      <h3 className={styles.heading}>{copy.signals}</h3>
      <Signals breakdown={detail.nlp_breakdown} />
      <dl className={styles.after}>
        <Row label={copy.nlpScore} value={formatScore("nlp", detail.nlp_score)} />
        <Row
          label={copy.llmScore}
          value={detail.llm_score === null ? copy.llmNotAsked : formatScore("llm", detail.llm_score)}
        />
        <Row label={copy.priority} value={formatScore("priority", detail.priority)} />
        <Row label={copy.strategy} value={detail.priority_strategy} />
      </dl>
    </GlossaryProvider>
  );
}
