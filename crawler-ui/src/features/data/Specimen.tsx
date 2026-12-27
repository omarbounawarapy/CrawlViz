import { formatScore } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { hasScore } from "../../utils/formatters";
import type { CrawlPage } from "../crawl-session";
import { FieldValue } from "./FieldValue";
import { specimenMessages as copy } from "./messages";
import styles from "./Specimen.module.css";
import { censusOf, excerptOf, fieldName, savedAt, textOf, type StoredRecord } from "./storedRecord";

/** The page in the graph this record was extracted from. */
export type GraphPage = Pick<CrawlPage, "node_id" | "llm_score">;

export interface SpecimenProps {
  record: StoredRecord;
  /** The columns that hold the blueprint's fields. */
  fields: string[];
  page: GraphPage | undefined;
  onOpenPage: (page: GraphPage) => void;
}

function scoreOf(record: StoredRecord, page: GraphPage | undefined): number | null {
  const score = [record.llm_score, page?.llm_score].find(hasScore);
  return typeof score === "number" ? score : null;
}

/** One extracted page: title, URL, excerpt, census and every field on demand. */
export function Specimen({ record, fields, page, onOpenPage }: SpecimenProps) {
  const url = textOf(record.url);
  const title = [record.title, record.name, url, record.id].map(textOf).find(Boolean) ?? copy.untitled;
  const excerpt = excerptOf(record);
  const saved = textOf(record.created_at);
  const score = scoreOf(record, page);

  return (
    <article className={styles.specimen}>
      <div className={styles.heading}>
        <h2>{title}</h2>
        {score !== null && (
          <span className={styles.score} title={copy.score}>
            {formatScore("llm", score)}
            <span className={styles.scale}>{copy.outOf}</span>
          </span>
        )}
      </div>
      {url && (
        <p className={styles.address}>
          <a href={url} target="_blank" rel="noopener noreferrer">
            {url}
            <span className="sr-only">{copy.newTab}</span>
          </a>
        </p>
      )}
      {excerpt && <p className={styles.excerpt}>{excerpt}</p>}
      <p className={styles.census}>
        {[censusOf(record, fields), saved && copy.saved(savedAt(saved))].filter(Boolean).join(" · ")}
      </p>
      {page && (
        <div className={styles.actions}>
          <Button
            aria-label={copy.openPageInGraph(title)}
            onClick={() => {
              onOpenPage(page);
            }}
          >
            {copy.openInGraph}
          </Button>
        </div>
      )}
      {fields.length > 0 && (
        <details className={styles.fields}>
          <summary className="disclosure">{copy.fields(fields.length)}</summary>
          <dl>
            {fields.map((key) => (
              <div key={key} className={styles.field}>
                <dt>{fieldName(key)}</dt>
                <dd>
                  <FieldValue cell={record[key]} />
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
}
