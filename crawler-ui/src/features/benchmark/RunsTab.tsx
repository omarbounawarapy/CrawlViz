import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { Button, Chip } from "../../shared/ui";
import { SectionTitle } from "../common";
import { fetchBenchmarkRun, fetchBenchmarkRuns } from "./api";
import styles from "./Benchmark.module.css";
import JobPanel from "./JobPanel";
import Loading from "./Loading";
import { runsMessages as copy } from "./messages";
import RunsTable from "./RunsTable";
import tableStyles from "./RunsTable.module.css";
import VisitOrder from "./VisitOrder";

// Mounted once per run, so a run's name never stands above the visit order of the one before it.
function RunDetail({ name }: { name: string }) {
  const detail = useApiResource(name, (signal) => fetchBenchmarkRun(name, signal));
  return (
    <>
      <SectionTitle>{name}</SectionTitle>
      <Loading state={detail}>{(run) => <VisitOrder run={run} />}</Loading>
    </>
  );
}

/** Start a run, and read the recorded ones. */
export default function RunsTab() {
  const runs = useApiResource("runs", fetchBenchmarkRuns);
  const [chosen, setChosen] = useState<string | null>(null);
  const [showReplays, setShowReplays] = useState(false);
  const [showInvalid, setShowInvalid] = useState(true);

  return (
    <>
      <JobPanel />
      <SectionTitle>{copy.title}</SectionTitle>
      <div role="group" aria-label={copy.rowsShown} className={tableStyles.filters}>
        <Chip
          pressed={showReplays}
          onClick={() => {
            setShowReplays(!showReplays);
          }}
        >
          {copy.replays}
        </Chip>
        <Chip
          pressed={showInvalid}
          onClick={() => {
            setShowInvalid(!showInvalid);
          }}
        >
          {copy.invalid}
        </Chip>
        <Button variant="quiet" onClick={runs.refetch}>
          {copy.refresh}
        </Button>
      </div>
      <p className={styles.note}>{copy.help}</p>
      <Loading state={runs}>
        {(recorded) => (
          <RunsTable
            runs={recorded.filter(({ replay, valid }) => (showReplays || !replay) && (showInvalid || valid))}
            chosen={chosen}
            onChoose={setChosen}
          />
        )}
      </Loading>
      {chosen !== null && <RunDetail key={chosen} name={chosen} />}
    </>
  );
}
