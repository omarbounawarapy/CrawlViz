import { failureText, useApiResource } from "../../shared/api";
import { formatCount } from "../../shared/lib";
import { classNames } from "../../shared/ui";
import { ScrollRegion } from "../common";
import { fetchAuditScore } from "./api";
import styles from "./AuditScore.module.css";
import shared from "./Benchmark.module.css";
import table from "./FigureTable.module.css";
import { figure, GRADE_NAMES, gradeName, GRADES } from "./labels";
import { auditMessages as copy } from "./messages";
import type { AnnotatorAgreement, AuditScoreReply } from "./replies";

const DIGITS = 3;
const SHORT_DIGITS = 2;

const agreementWords = (score: AuditScoreReply) => {
  const [low, high] = score.kappa_ci;
  return copy.agreement({
    n: score.n,
    sampled: score.sampled,
    agreement: figure(score.agreement_binary, DIGITS),
    kappa: figure(score.kappa, DIGITS),
    low: figure(low, SHORT_DIGITS),
    high: figure(high, SHORT_DIGITS),
    precision: figure(score.relevant_precision, SHORT_DIGITS),
    recall: figure(score.relevant_recall, SHORT_DIGITS),
  });
};

const betweenWords = (between: AnnotatorAgreement) =>
  copy.betweenAnnotators(
    between.n,
    figure(between.agreement, DIGITS),
    figure(between.kappa, DIGITS),
    figure(between.kappa_binary, DIGITS),
  );

/** How often each pair of labels was given: the judge in rows, the annotator in columns. */
function ConfusionTable({ rows }: { rows: number[][] }) {
  return (
    <ScrollRegion label={copy.confusion}>
      <table className={table.table}>
        <caption className="sr-only">{copy.confusion}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.corner}</th>
            {GRADES.map((grade) => (
              <th scope="col" key={grade}>
                {GRADE_NAMES[grade]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((counts, judge) => (
            <tr key={gradeName(judge)}>
              <th scope="row">{gradeName(judge)}</th>
              {counts.map((count, human) => (
                <td key={gradeName(human)} className={classNames(judge === human && styles.agreed)}>
                  {formatCount(count)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

export interface AuditScoreProps {
  annotator: string;
  /** How many answers were saved; the score loads again when it changes. */
  saves: number;
}

/** How the judge's labels compare with the annotator's. */
export default function AuditScore({ annotator, saves }: AuditScoreProps) {
  const { data: score, error } = useApiResource(`${annotator}:${String(saves)}`, (signal) =>
    fetchAuditScore(annotator, signal),
  );
  if (error) return <p className={shared.note}>{copy.noScore(failureText(error))}</p>;
  if (!score) return null;
  return (
    <>
      <p className={shared.note}>{agreementWords(score)}</p>
      {score.human_vs_annotator1 && <p className={shared.note}>{betweenWords(score.human_vs_annotator1)}</p>}
      <ConfusionTable rows={score.confusion} />
    </>
  );
}
