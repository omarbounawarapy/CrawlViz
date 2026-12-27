import { Field, Select } from "../../shared/ui";
import type { Dataset } from "./api";
import styles from "./DataExplorer.module.css";
import { dataMessages as copy } from "./messages";
import { savedAt } from "./storedRecord";

const PAGE_SIZES = [10, 25, 50];

/** Which records the page shows; changing any part goes back to the first of them. */
export interface Choice {
  datasetId: string;
  /** One run of the dataset, or empty for all of them. */
  runId: string;
  perPage: number;
}

export interface DatasetChoiceProps {
  choice: Choice;
  onChange: (choice: Choice) => void;
  /** The stored datasets; undefined when they could not be loaded. */
  datasets: Dataset[] | undefined;
}

/** Picks a dataset, one run of it, and how many records to show at once. */
export function DatasetChoice({ choice, onChange, datasets = [] }: DatasetChoiceProps) {
  const { datasetId, runId, perPage } = choice;
  const dataset = datasets.find((each) => each.dataset_id === datasetId);
  const runs = dataset?.runs ?? [];
  return (
    <div className={styles.choice}>
      <Field label={copy.dataset} hint={dataset && <span className={styles.id}>{copy.table(datasetId)}</span>}>
        <Select
          value={datasetId}
          disabled={datasets.length === 0}
          onChange={(event) => {
            onChange({ ...choice, datasetId: event.target.value, runId: "" });
          }}
        >
          <option value="">{datasets.length === 0 ? copy.noDatasets : copy.chooseDataset}</option>
          {datasets.map(({ dataset_id: id, blueprint_name: blueprint, site }) => (
            <option key={id} value={id}>
              {[blueprint, site].filter(Boolean).join(" · ")}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={copy.run} hint={runId && <span className={styles.id}>{runId}</span>}>
        <Select
          value={runId}
          disabled={runs.length === 0}
          onChange={(event) => {
            onChange({ ...choice, runId: event.target.value });
          }}
        >
          <option value="">{copy.allRuns}</option>
          {runs.map((run) => (
            <option key={run.run_id} value={run.run_id}>
              {copy.runOption(savedAt(run.last_saved_at), run.records)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={copy.perPage}>
        <Select
          value={perPage}
          disabled={!datasetId}
          onChange={(event) => {
            onChange({ ...choice, perPage: Number(event.target.value) });
          }}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
