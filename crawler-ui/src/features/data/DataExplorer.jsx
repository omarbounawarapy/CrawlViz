/**
 * Data: what the crawler actually stored, as a specimen sheet.
 *
 * Each extracted page is an entry: serif title, its URL, a short excerpt, a
 * one-line census of the fields it holds, and every field on demand. When the
 * page also exists in the current graph, its LLM score (the one place
 * vermilion means "promising") and an "Open in graph" link appear beside it.
 */
import { useMemo, useState } from "react";
import { useApiResource } from "../../shared/api";
import { fetchDatasets, fetchRecords } from "./api";
import { ExportRow } from "./ExportRow";
import { formatCount } from "../../shared/lib";
import { getTheme } from "../../theme";
import { Page, Field, Select } from "../common";
import { Button } from "../../shared/ui";
import Specimen from "./Specimen";
import { plural, when } from "./storedRecord";

const theme = getTheme();
const { text, background, accent } = theme.colors;

const CORE = new Set(["id", "crawl_id", "url", "created_at", "title", "llm_score"]);

const LIMITS = [10, 25, 50];

const DEFAULT_LIMIT = 25;

export default function DataExplorer({ graphNodes, onOpenNode }) {
  const [datasetId, setDatasetId] = useState("");
  const [runId, setRunId] = useState("");
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [offset, setOffset] = useState(0);

  // A newer choice cancels the load it replaces, so a slow answer for the dataset you left
  // cannot land on top of the one you are looking at.
  const datasetList = useApiResource("datasets", fetchDatasets);
  const sample = useApiResource(datasetId ? JSON.stringify([datasetId, runId, limit, offset]) : null, (signal) =>
    fetchRecords(datasetId, runId || null, limit, offset, signal),
  );
  const resources = [sample, datasetList];
  const error = resources.find((resource) => resource.error)?.error;
  const retry = () => resources.filter((resource) => resource.error).forEach((resource) => resource.refetch());

  const datasets = datasetList.data ?? [];
  const dataset = datasets.find((candidate) => candidate.dataset_id === datasetId);
  const runs = dataset?.runs ?? [];

  // page URL -> node, so a stored page can point back at the graph.
  const nodeByUrl = useMemo(() => {
    const m = new Map();
    if (graphNodes) for (const n of graphNodes.values()) if (n.url) m.set(n.url, n);
    return m;
  }, [graphNodes]);

  const onDataset = (id) => {
    setDatasetId(id);
    setRunId("");
    setOffset(0);
  };
  const onRun = (id) => {
    setRunId(id);
    setOffset(0);
  };
  const onLimit = (perPage) => {
    setLimit(perPage);
    setOffset(0);
  };

  const rows = sample.data?.records ?? [];
  const fields = rows.length ? Object.keys(rows[0]).filter((c) => !CORE.has(c)) : [];
  const total = sample.data?.total ?? 0;
  const range = rows.length ? `${formatCount(offset + 1)} to ${formatCount(offset + rows.length)}` : "0";

  return (
    <Page
      title="Extracted data"
      lead="What the crawler actually stored. Choose a dataset, and one run of it if you want."
      width={820}
    >
      <div className="form-grid form-grid-3" style={{ marginBottom: 4 }}>
        <Field
          label="Dataset"
          hint={dataset ? <span style={{ wordBreak: "break-all" }}>Table {dataset.dataset_id}</span> : undefined}
        >
          <Select value={datasetId} onChange={(e) => onDataset(e.target.value)} disabled={datasets.length === 0}>
            <option value="">{datasets.length === 0 && !error ? "No datasets yet" : "Choose a dataset"}</option>
            {datasets.map((d) => (
              <option key={d.dataset_id} value={d.dataset_id}>
                {[d.blueprint_name, d.site].filter(Boolean).join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Run"
          hint={
            runId ? (
              <span style={{ fontFamily: theme.typography.fontMono, fontSize: 12, wordBreak: "break-all" }}>
                {runId}
              </span>
            ) : undefined
          }
        >
          <Select value={runId} onChange={(e) => onRun(e.target.value)} disabled={runs.length === 0}>
            <option value="">All runs</option>
            {runs.map((run) => (
              <option key={run.run_id} value={run.run_id}>
                {[when(run.last_saved_at), plural(run.records, "record", "records")].join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Per page">
          <Select value={limit} onChange={(e) => onLimit(Number(e.target.value))} disabled={!datasetId}>
            {LIMITS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {error && (
        <div role="alert" style={{ maxWidth: "60ch", margin: "8px 0 20px" }}>
          <p style={{ fontSize: 14, color: accent.red, marginBottom: 12 }}>
            Could not load records: {error.message}. Check that the backend is running (make dev-backend), then try
            again.
          </p>
          <Button onClick={retry}>Try again</Button>
        </div>
      )}

      {sample.loading && (
        <p role="status" style={{ fontSize: 14, color: text.muted, margin: "16px 0" }}>
          Loading records…
        </p>
      )}

      {!datasetId && !error && (
        <div style={{ marginTop: 24 }}>
          <p style={{ fontFamily: theme.typography.fontDisplay, fontSize: 20, color: text.primary, marginBottom: 6 }}>
            No dataset chosen.
          </p>
          <p style={{ fontSize: 14, color: text.muted, maxWidth: "52ch" }}>
            Records appear here once you choose a dataset above.
          </p>
        </div>
      )}

      {datasetId && !error && !sample.loading && (
        <section aria-label="Extracted records" style={{ marginTop: 16 }}>
          <p role="status" style={{ fontSize: 14, color: text.secondary, marginBottom: 12 }}>
            {rows.length === 0 ? "No records matched." : `Showing ${range} of ${plural(total, "record", "records")}.`}
          </p>
          {dataset && rows.length > 0 && <ExportRow dataset={dataset} runId={runId || null} />}
          {rows.map((row) => (
            <Specimen
              key={row.id ?? row.url}
              row={row}
              fields={fields}
              node={nodeByUrl.get(row.url)}
              onOpenNode={onOpenNode}
            />
          ))}
          <div
            style={{
              display: "flex",
              gap: 12,
              alignItems: "center",
              borderTop: `1px solid ${background.border}`,
              padding: "14px 0 0",
            }}
          >
            <Button onClick={() => setOffset(Math.max(0, offset - limit))} disabled={offset === 0}>
              Previous
            </Button>
            <span className="num" style={{ fontSize: 13, color: text.muted }}>
              {range}
            </span>
            <Button onClick={() => setOffset(offset + limit)} disabled={offset + rows.length >= total}>
              Next
            </Button>
          </div>
        </section>
      )}
    </Page>
  );
}
