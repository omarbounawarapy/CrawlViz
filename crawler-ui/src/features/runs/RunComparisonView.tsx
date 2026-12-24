import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { MISSING, formatCount, formatScore } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { Page } from "../common";
import { fetchComparison, type InputDifference, type ReachedPage, type RunComparison, type RunSummary } from "./api";
import { runsMessages } from "./messages";
import styles from "./RunComparisonView.module.css";
import { runName } from "./runName";
import { durationWords, endWords, modeWords, startWords, tokenWords } from "./runWords";

const copy = runsMessages.comparison;
const PAGE_WIDTH = 1040;
const PAGES_PER_STEP = 25;

const FIGURES: Record<keyof typeof copy.figures, (run: RunSummary) => string> = {
  name: runName,
  started: startWords,
  mode: modeWords,
  fetched: (run) => countWords(run.pages_fetched),
  followed: (run) => countWords(run.pages_expanded),
  calls: (run) => countWords(run.llm_calls),
  tokens: tokenWords,
  duration: durationWords,
  ended: endWords,
};

const countWords = (count: number | null) => (count === null ? MISSING : formatCount(count));

function valueWords(value: unknown): string {
  if (value === null || value === undefined) return copy.notSet;
  return typeof value === "string" ? value : JSON.stringify(value);
}

export interface RunComparisonViewProps {
  firstId: string;
  secondId: string;
  onBack: () => void;
}

/** What two recorded runs were started with, how they went, and the pages only one reached. */
export function RunComparisonView({ firstId, secondId, onBack }: RunComparisonViewProps) {
  const { data, error } = useApiResource(`compare:${firstId}:${secondId}`, (signal) =>
    fetchComparison(firstId, secondId, signal),
  );
  return (
    <Page title={copy.title} lead={null} width={PAGE_WIDTH} aside={null}>
      <Button onClick={onBack}>{copy.back}</Button>
      {!data && !error && <p role="status">{copy.loading}</p>}
      {error && <p role="alert">{copy.failed(error.message)}</p>}
      {data && (
        <>
          <Results comparison={data} />
          <Inputs comparison={data} />
          <Pages comparison={data} />
        </>
      )}
    </Page>
  );
}

function SidesTable({ corner, rows }: { corner: string; rows: { name: string; first: string; second: string }[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th scope="col">{corner}</th>
          <th scope="col">{copy.first}</th>
          <th scope="col">{copy.second}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, first, second }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{first}</td>
            <td>{second}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Results({ comparison }: { comparison: RunComparison }) {
  const { fetched_by_both: byBoth, only_first: onlyFirst, only_second: onlySecond } = comparison;
  // Counted from the pages, as a run that was cut off has no figure of its own.
  const first = { ...comparison.first, pages_fetched: byBoth + onlyFirst.length };
  const second = { ...comparison.second, pages_fetched: byBoth + onlySecond.length };
  const rows = (Object.keys(FIGURES) as (keyof typeof FIGURES)[]).map((key) => ({
    name: copy.figures[key],
    first: FIGURES[key](first),
    second: FIGURES[key](second),
  }));
  return (
    <section>
      <h2 className={styles.heading}>{copy.results}</h2>
      <SidesTable corner={copy.figure} rows={rows} />
    </section>
  );
}

const differenceRow = ({ area, path, first, second }: InputDifference) => ({
  name: area === "run" ? (copy.runInputs[path] ?? path) : `${copy.areas[area]}: ${path}`,
  first: valueWords(first),
  second: valueWords(second),
});

function Inputs({ comparison: { inputs_known: known, differences, prompts } }: { comparison: RunComparison }) {
  return (
    <section>
      <h2 className={styles.heading}>{copy.inputs}</h2>
      {!known && <p>{copy.inputsUnknown}</p>}
      {known && differences.length === 0 && <p>{copy.sameInputs}</p>}
      {differences.length > 0 && <SidesTable corner={copy.input} rows={differences.map(differenceRow)} />}
      {prompts && (
        <p>{copy.prompts(formatCount(prompts.both), formatCount(prompts.first), formatCount(prompts.second))}</p>
      )}
    </section>
  );
}

function Pages({ comparison }: { comparison: RunComparison }) {
  const { only_first: onlyFirst, only_second: onlySecond } = comparison;
  return (
    <section>
      <h2 className={styles.heading}>{copy.pages}</h2>
      <p>
        {copy.byBoth(formatCount(comparison.fetched_by_both))}
        {onlyFirst.length + onlySecond.length > 0 && ` ${copy.order}`}
      </p>
      <div className={styles.sides}>
        <PageList title={copy.onlyFirst(formatCount(onlyFirst.length))} pages={onlyFirst} />
        <PageList title={copy.onlySecond(formatCount(onlySecond.length))} pages={onlySecond} />
      </div>
    </section>
  );
}

function PageList({ title, pages }: { title: string; pages: ReachedPage[] }) {
  const [shown, setShown] = useState(PAGES_PER_STEP);
  const left = pages.length - shown;
  return (
    <div>
      <h3 className={styles.heading}>{title}</h3>
      {pages.length === 0 && <p>{copy.none}</p>}
      <ul className={styles.pages}>
        {pages.slice(0, shown).map((page) => (
          <li key={page.url}>
            <span className={styles.url}>{page.url}</span>
            <span className="num">{formatScore("priority", page.priority)}</span>
          </li>
        ))}
      </ul>
      {left > 0 && (
        <Button
          onClick={() => {
            setShown(shown + PAGES_PER_STEP);
          }}
        >
          {copy.showMore(formatCount(Math.min(left, PAGES_PER_STEP)))}
        </Button>
      )}
    </div>
  );
}
