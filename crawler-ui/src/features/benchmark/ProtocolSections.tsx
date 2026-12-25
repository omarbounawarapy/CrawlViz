import { formatCount } from "../../shared/lib";
import { Row, SectionTitle } from "../common";
import ArmLabel from "./ArmLabel";
import styles from "./Benchmark.module.css";
import { overviewMessages as copy } from "./messages";
import protocolStyles from "./ProtocolSections.module.css";
import type { ProtocolSummary } from "./replies";

/** A model on this machine, or the same as another role's, has no provider worth naming. */
const modelWords = ({ provider, model }: ProtocolSummary["models"][number]) =>
  provider === "local" || provider.startsWith("same") ? model : `${provider} ${model}`;

export interface ProtocolSectionsProps {
  protocol: ProtocolSummary;
  /** How many result files there are. */
  runs: number;
}

/** The study protocol: hypotheses, design and what was amended. */
export default function ProtocolSections({ protocol, runs }: ProtocolSectionsProps) {
  return (
    <>
      <SectionTitle>{copy.hypotheses}</SectionTitle>
      {protocol.hypotheses.map(({ id, text, comparison }) => (
        <Row key={id} label={id} note={copy.hypothesis(text, comparison)} />
      ))}
      <p className={styles.note}>{copy.primaryMetric(protocol.primary_metric)}</p>

      <SectionTitle>{copy.design}</SectionTitle>
      <Row label={copy.budgets}>{protocol.budgets.map(formatCount).join(" / ")}</Row>
      {protocol.arms.map(({ arm, scopes, llm, repeats }) => (
        <Row key={arm} label={<ArmLabel id={arm} />} note={copy.armNote(scopes, llm)}>
          {repeats}
        </Row>
      ))}
      {protocol.models.map((model) => (
        <Row key={model.role} label={model.role}>
          {modelWords(model)}
        </Row>
      ))}
      <Row label={copy.resultFiles}>{formatCount(runs)}</Row>

      {protocol.amendments.length > 0 && <SectionTitle>{copy.amendments}</SectionTitle>}
      {protocol.amendments.map(({ title, body }) => (
        <details key={title} className={protocolStyles.amendment}>
          <summary className={styles.summary}>{title}</summary>
          <p className={protocolStyles.body}>{body}</p>
        </details>
      ))}
    </>
  );
}
