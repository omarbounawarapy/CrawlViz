import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { formatCount } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { Page } from "../common";
import { deleteRun, fetchRuns, rerunCrawl, restoreRun, type RunSummary } from "./api";
import { runsMessages as copy } from "./messages";
import { runName } from "./runName";
import styles from "./RunsPage.module.css";
import { RunComparisonView } from "./RunComparisonView";
import { RUNS_COMPARED, RunsTable } from "./RunsTable";

const PAGE_SIZE = 25;
const PAGE_WIDTH = 1040;

export interface RunsPageProps {
  /** Show the run in the graph. Rejects with the reason when it cannot be loaded. */
  onOpen: (run: RunSummary) => Promise<void>;
  /** A crawl was started from here, so the app can show it. */
  onStarted: () => void;
  /** Take the run to the Run page, to change something before it starts. */
  onEdit: (run: RunSummary) => void;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The recorded crawls: open one in the graph, or delete it and take that back. */
export default function RunsPage({ onOpen, onStarted, onEdit }: RunsPageProps) {
  const [offset, setOffset] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<RunSummary | null>(null);
  const [selected, setSelected] = useState<RunSummary[]>([]);
  const [comparing, setComparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, error, loading, refetch } = useApiResource(`runs:${String(offset)}`, (signal) =>
    fetchRuns(PAGE_SIZE, offset, signal),
  );

  const attempt = async (action: () => Promise<void>) => {
    setProblem(null);
    try {
      await action();
    } catch (reason: unknown) {
      setProblem(copy.actionFailed(reasonOf(reason)));
    }
  };
  const select = (run: RunSummary, ticked: boolean) => {
    setSelected((runs) => [...runs.filter(({ run_id }) => run_id !== run.run_id), ...(ticked ? [run] : [])]);
  };
  const handleOpen = (run: RunSummary) => {
    setOpeningId(run.run_id);
    void attempt(() => onOpen(run)).finally(() => {
      setOpeningId(null);
    });
  };
  const handleDelete = (run: RunSummary) =>
    void attempt(async () => {
      await deleteRun(run.run_id);
      setDeleted(run);
      select(run, false);
      // The last run of a page is gone, so the page before it is shown.
      if (data?.runs.length === 1 && offset > 0) setOffset(offset - PAGE_SIZE);
      else refetch();
    });
  const handleRerun = (run: RunSummary) =>
    void attempt(async () => {
      await rerunCrawl(run.run_id);
      onStarted();
    });
  const handleUndo = (run: RunSummary) =>
    void attempt(async () => {
      await restoreRun(run.run_id);
      setDeleted(null);
      refetch();
    });

  const total = data?.total ?? 0;
  const [first, second] = selected;
  if (comparing && first && second)
    return (
      <RunComparisonView
        firstId={first.run_id}
        secondId={second.run_id}
        onBack={() => {
          setComparing(false);
        }}
      />
    );
  return (
    <Page title={copy.title} lead={copy.lead} width={PAGE_WIDTH} aside={null}>
      <div role="status" className={styles.notice}>
        {deleted && (
          <p>
            {copy.deleted(runName(deleted))}{" "}
            <Button
              onClick={() => {
                handleUndo(deleted);
              }}
            >
              {copy.undo}
            </Button>
          </p>
        )}
        {loading && !data && <p>{copy.loading}</p>}
        {data && total === 0 && <p>{copy.empty}</p>}
      </div>
      {(problem ?? error) && (
        <p role="alert" className={styles.problem}>
          {problem ?? copy.loadFailed(reasonOf(error))}
        </p>
      )}
      {data && total > 0 && (
        <>
          <div className={styles.compare}>
            <span role="status">
              {first ? selected.length < RUNS_COMPARED && copy.selectOneMore(runName(first)) : copy.selectTwo}
            </span>
            {second && (
              <Button
                onClick={() => {
                  setComparing(true);
                }}
              >
                {copy.compare}
              </Button>
            )}
            {first && (
              <Button
                onClick={() => {
                  setSelected([]);
                }}
              >
                {copy.clearSelection}
              </Button>
            )}
          </div>
          <RunsTable
            runs={data.runs}
            openingId={openingId}
            onOpen={handleOpen}
            onDelete={handleDelete}
            onRerun={handleRerun}
            onEdit={onEdit}
            selected={selected}
            onSelect={select}
          />
          <nav className={styles.pages} aria-label={copy.caption}>
            <span>
              {copy.range(formatCount(offset + 1), formatCount(offset + data.runs.length), formatCount(total))}
            </span>
            {total > PAGE_SIZE && (
              <>
                <Button
                  disabled={offset === 0}
                  onClick={() => {
                    setOffset(Math.max(0, offset - PAGE_SIZE));
                  }}
                >
                  {copy.newer}
                </Button>
                <Button
                  disabled={offset + PAGE_SIZE >= total}
                  onClick={() => {
                    setOffset(offset + PAGE_SIZE);
                  }}
                >
                  {copy.older}
                </Button>
              </>
            )}
          </nav>
        </>
      )}
    </Page>
  );
}
