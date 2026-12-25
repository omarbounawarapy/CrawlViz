import { classNames } from "../../shared/ui";
import shared from "./Benchmark.module.css";
import { GRADE_NAMES, gradeName, GRADES, RELEVANT_FROM } from "./labels";
import { visitMessages as copy } from "./messages";
import type { BenchmarkRun } from "./replies";
import styles from "./VisitOrder.module.css";

const CELL_CLASSES = [styles.irrelevant, styles.topical, styles.target];
const JSON_INDENT = 2;

const cellClass = (label: number) => classNames(styles.cell, CELL_CLASSES[label]);

/** A page's name as the graph has it: percent-encoded, unless its text is not a valid encoding. */
function pageTitle(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

/** The pages a run fetched, one cell each in the order it fetched them: the order is the result. */
export default function VisitOrder({ run }: { run: BenchmarkRun }) {
  const visits = run.labels.map((label, index) => ({
    position: index + 1,
    label,
    title: pageTitle(run.sequence[index] ?? ""),
  }));
  const relevant = visits.filter(({ label }) => label >= RELEVANT_FROM).map(({ position }) => position);
  const facts = [
    copy.relevant(relevant.length, visits.length),
    run.replay_misses > 0 && copy.misses(run.replay_misses),
    run.short && copy.short,
  ];
  return (
    <>
      <p className={shared.note}>{facts.filter(Boolean).join(" · ")}</p>
      <div role="img" aria-label={copy.picture(relevant)} className={styles.cells}>
        {visits.map(({ position, label, title }) => (
          <span key={position} title={copy.cell(position, title, gradeName(label))} className={cellClass(label)} />
        ))}
      </div>
      <ul aria-label={copy.key} className={styles.key}>
        {GRADES.map((grade) => (
          <li key={grade}>
            <span aria-hidden="true" className={cellClass(grade)} />
            {GRADE_NAMES[grade]}
          </li>
        ))}
      </ul>
      <details>
        <summary className={shared.summary}>{copy.asList}</summary>
        <ol className={styles.list}>
          {visits.map(({ position, label, title }) => (
            <li key={position}>{copy.listItem(title, gradeName(label))}</li>
          ))}
        </ol>
      </details>
      <details>
        <summary className={shared.summary}>{copy.manifest}</summary>
        <pre className={styles.manifest}>
          {JSON.stringify({ manifest: run.manifest, settings: run.settings }, null, JSON_INDENT)}
        </pre>
      </details>
    </>
  );
}
