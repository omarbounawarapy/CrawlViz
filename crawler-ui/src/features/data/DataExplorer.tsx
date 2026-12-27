import { useMemo, useState } from "react";
import { failureText, useApiResource } from "../../shared/api";
import { Button } from "../../shared/ui";
import { Page } from "../common";
import type { CrawlState } from "../crawl-session";
import { fetchDatasets, fetchRecords, type RecordPage } from "./api";
import styles from "./DataExplorer.module.css";
import { DatasetChoice, type Choice } from "./DatasetChoice";
import { ExportRow } from "./ExportRow";
import { dataMessages as copy } from "./messages";
import { Specimen, type GraphPage } from "./Specimen";
import { fieldsOf, textOf } from "./storedRecord";

const PAGE_WIDTH = 820;
const NOTHING_CHOSEN: Choice = { datasetId: "", runId: "", perPage: 25 };
const NO_RECORDS: RecordPage = { total: 0, records: [] };

export interface DataExplorerProps {
  graphNodes: CrawlState["nodes"];
  onOpenNode: (page: GraphPage) => void;
}

/**
 * What the crawler stored, one entry for each extracted page. A page that is also in the current
 * graph gets a button that opens it there.
 */
export default function DataExplorer({ graphNodes, onOpenNode }: DataExplorerProps) {
  const [choice, setChoice] = useState(NOTHING_CHOSEN);
  const [offset, setOffset] = useState(0);
  const { datasetId, runId, perPage } = choice;

  // A newer choice cancels the load it replaces, so a slow answer for the dataset you left
  // cannot land on top of the one you are looking at.
  const datasets = useApiResource("datasets", fetchDatasets);
  const sample = useApiResource(datasetId ? JSON.stringify([datasetId, runId, perPage, offset]) : null, (signal) =>
    fetchRecords(datasetId, runId || null, perPage, offset, signal),
  );
  const failed = [sample, datasets].filter(({ error }) => error !== null);
  const dataset = datasets.data?.find((each) => each.dataset_id === datasetId);
  const pageByUrl = useMemo(() => new Map([...graphNodes.values()].map((page) => [page.url, page])), [graphNodes]);

  const { records, total } = sample.data ?? NO_RECORDS;
  const fields = fieldsOf(records);
  const last = offset + records.length;
  const range = records.length > 0 ? copy.range(offset + 1, last) : copy.emptyRange;

  return (
    <Page title={copy.title} lead={copy.lead} width={PAGE_WIDTH}>
      <DatasetChoice
        choice={choice}
        datasets={datasets.data}
        onChange={(changed) => {
          setChoice(changed);
          setOffset(0);
        }}
      />
      {failed[0] && (
        <div role="alert" className={styles.failure}>
          <p>{copy.failed(failureText(failed[0].error))}</p>
          <Button
            onClick={() => {
              failed.forEach(({ refetch }) => {
                refetch();
              });
            }}
          >
            {copy.retry}
          </Button>
        </div>
      )}
      {sample.loading && (
        <p role="status" className={styles.loading}>
          {copy.loading}
        </p>
      )}
      {!datasetId && failed.length === 0 && (
        <div className={styles.none}>
          <p className={styles.missing}>{copy.noneChosen}</p>
          <p>{copy.noneChosenHint}</p>
        </div>
      )}
      {datasetId && failed.length === 0 && !sample.loading && (
        <section aria-label={copy.records} className={styles.records}>
          <p role="status" className={styles.count}>
            {records.length === 0 ? copy.noMatch : copy.showing(range, total)}
          </p>
          {dataset && records.length > 0 && <ExportRow dataset={dataset} runId={runId || null} />}
          {records.map((record) => (
            <Specimen
              key={textOf(record.id) || textOf(record.url)}
              record={record}
              fields={fields}
              page={pageByUrl.get(textOf(record.url))}
              onOpenPage={onOpenNode}
            />
          ))}
          <div className={styles.pager}>
            <Button
              disabled={offset === 0}
              onClick={() => {
                setOffset(Math.max(0, offset - perPage));
              }}
            >
              {copy.previous}
            </Button>
            <span>{range}</span>
            <Button
              disabled={last >= total}
              onClick={() => {
                setOffset(offset + perPage);
              }}
            >
              {copy.next}
            </Button>
          </div>
        </section>
      )}
    </Page>
  );
}
