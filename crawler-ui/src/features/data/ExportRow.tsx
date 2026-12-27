import { useState } from "react";
import { failureText } from "../../shared/api";
import { Button } from "../../shared/ui";
import { fetchDatasetExport, type Dataset, type ExportFormat } from "./api";
import styles from "./ExportRow.module.css";
import { exportMessages as copy } from "./messages";

const FORMATS: readonly ExportFormat[] = ["csv", "jsonl"];
const MEDIA_TYPES: Record<ExportFormat, string> = { csv: "text/csv", jsonl: "application/x-ndjson" };
// Excel reads a CSV file as UTF-8 only when it starts with this mark.
const UTF8_MARK = "\ufeff";

export interface ExportRowProps {
  dataset: Dataset;
  /** Keep the records of this run only; null exports the whole dataset. */
  runId: string | null;
}

function save(fileName: string, format: ExportFormat, content: string): void {
  const parts = format === "csv" ? [UTF8_MARK, content] : [content];
  const url = URL.createObjectURL(new Blob(parts, { type: MEDIA_TYPES[format] }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Saves the chosen records as a file. */
export function ExportRow({ dataset, runId }: ExportRowProps) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const handleExport = async (format: ExportFormat) => {
    setBusy(true);
    setProblem(null);
    try {
      const content = await fetchDatasetExport(dataset.dataset_id, runId, format);
      const name = [dataset.blueprint_name, dataset.site, runId].filter(Boolean).join("-");
      save(`${name.replace(/[^\w.-]+/g, "_")}.${format}`, format, content);
    } catch (error: unknown) {
      setProblem(copy.failed(failureText(error)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.row}>
      {FORMATS.map((format) => (
        <Button key={format} disabled={busy} onClick={() => void handleExport(format)}>
          {copy[format]}
        </Button>
      ))}
      <p role="status" className={styles.note}>
        {busy ? copy.exporting : runId === null ? copy.wholeDataset : copy.oneRun}
      </p>
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
    </div>
  );
}
