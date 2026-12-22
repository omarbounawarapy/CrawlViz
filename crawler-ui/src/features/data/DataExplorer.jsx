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
import { fetchValidationTables, fetchValidationCrawls, fetchValidationSample } from "./api";
import { getTheme } from "../../theme";
import { Page, Field, Select, Button } from "../common";
import Specimen from "./Specimen";
import { plural, when } from "./storedRecord";

const theme = getTheme();
const { text, background, accent } = theme.colors;

const CORE = new Set(["id", "crawl_id", "url", "created_at", "title"]);

const LIMITS = [10, 25, 50];

const DEFAULT_LIMIT = 25;

export default function DataExplorer({ graphNodes, onOpenNode }) {
  const [table, setTable] = useState("");
  const [crawlId, setCrawlId] = useState("");
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [offset, setOffset] = useState(0);

  // A newer choice cancels the load it replaces, so a slow answer for the dataset you left
  // cannot land on top of the one you are looking at.
  const tableList = useApiResource("tables", fetchValidationTables);
  const crawlList = useApiResource(table || null, (signal) => fetchValidationCrawls(table, signal));
  const sample = useApiResource(table ? JSON.stringify([table, crawlId, limit, offset]) : null, (signal) =>
    fetchValidationSample(table, crawlId || null, limit, offset, signal),
  );
  const resources = [sample, crawlList, tableList];
  const error = resources.find((resource) => resource.error)?.error;
  const retry = () => resources.filter((resource) => resource.error).forEach((resource) => resource.refetch());

  const tables = tableList.data?.tables ?? [];
  // While another dataset's runs load, the hook still holds the ones of the dataset before.
  const crawls = table && !crawlList.loading ? (crawlList.data?.crawls ?? []) : [];

  // page URL -> node, so a stored page can point back at the graph.
  const nodeByUrl = useMemo(() => {
    const m = new Map();
    if (graphNodes) for (const n of graphNodes.values()) if (n.url) m.set(n.url, n);
    return m;
  }, [graphNodes]);

  const onTable = (name) => {
    setTable(name);
    setCrawlId("");
    setOffset(0);
  };
  const onCrawl = (id) => {
    setCrawlId(id);
    setOffset(0);
  };
  const onLimit = (perPage) => {
    setLimit(perPage);
    setOffset(0);
  };

  const rows = sample.data?.rows ?? [];
  const fields = rows.length ? Object.keys(rows[0]).filter((c) => !CORE.has(c)) : [];
  const first = offset + 1;

  return (
    <Page
      title="Extracted data"
      lead="What the crawler actually stored. Choose a dataset, and one run of it if you want."
      width={820}
    >
      <div className="form-grid form-grid-3" style={{ marginBottom: 4 }}>
        <Field label="Dataset">
          <Select value={table} onChange={(e) => onTable(e.target.value)} disabled={tables.length === 0}>
            <option value="">{tables.length === 0 && !error ? "No datasets yet" : "Choose a dataset"}</option>
            {tables.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Run"
          hint={
            crawlId ? (
              <span style={{ fontFamily: theme.typography.fontMono, fontSize: 12, wordBreak: "break-all" }}>
                {crawlId}
              </span>
            ) : undefined
          }
        >
          <Select value={crawlId} onChange={(e) => onCrawl(e.target.value)} disabled={!table || crawls.length === 0}>
            <option value="">All runs</option>
            {crawls.map((c) => (
              <option key={c.crawl_id} value={c.crawl_id}>
                {[when(c.last_seen), plural(c.count, "record", "records")].join(" · ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Per page">
          <Select value={limit} onChange={(e) => onLimit(Number(e.target.value))} disabled={!table}>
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

      {!table && !error && (
        <div style={{ marginTop: 24 }}>
          <p style={{ fontFamily: theme.typography.fontDisplay, fontSize: 20, color: text.primary, marginBottom: 6 }}>
            No dataset chosen.
          </p>
          <p style={{ fontSize: 14, color: text.muted, maxWidth: "52ch" }}>
            Records appear here once you choose a dataset above.
          </p>
        </div>
      )}

      {table && !error && !sample.loading && (
        <section aria-label="Extracted records" style={{ marginTop: 16 }}>
          <p role="status" style={{ fontSize: 14, color: text.secondary, marginBottom: 12 }}>
            {rows.length === 0
              ? "No records matched."
              : `${plural(rows.length, "page", "pages")} from ${table}${offset > 0 ? `, starting at ${first}` : ""}.`}
          </p>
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
              {rows.length ? `${first}–${offset + rows.length}` : "0"}
            </span>
            <Button onClick={() => setOffset(offset + limit)} disabled={rows.length < limit}>
              Next
            </Button>
          </div>
        </section>
      )}
    </Page>
  );
}
