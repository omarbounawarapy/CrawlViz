import { formatCount } from "../../shared/lib";
import { classNames, Status } from "../../shared/ui";
import { ScrollRegion } from "../common";
import ArmLabel from "./ArmLabel";
import { armName } from "./arms";
import table from "./FigureTable.module.css";
import { figure } from "./labels";
import { runsMessages as copy } from "./messages";
import type { BenchmarkRunSummary } from "./replies";
import styles from "./RunsTable.module.css";

function runState(run: BenchmarkRunSummary): string {
  if (!run.valid) return copy.invalidRun;
  return run.short ? copy.shortRun : run.status;
}

interface RunRowProps {
  run: BenchmarkRunSummary;
  chosen: boolean;
  onChoose: (name: string) => void;
}

function RunRow({ run, chosen, onChoose }: RunRowProps) {
  const replay = run.replay ? copy.replay : "";
  // A click anywhere on the row chooses it; the button is what the keyboard and screen readers use.
  return (
    <tr
      className={classNames(styles.row, chosen && styles.chosen)}
      onClick={() => {
        onChoose(run.name);
      }}
    >
      <th scope="row">
        <button
          type="button"
          className={styles.arm}
          aria-pressed={chosen}
          aria-label={copy.runLabel(armName(run.policy), replay, run.rep)}
        >
          <ArmLabel id={run.policy} />
          {replay}
        </button>
      </th>
      <td>{run.rep}</td>
      <td>{formatCount(run.budget)}</td>
      <td>{formatCount(run.fetched)}</td>
      <td>{formatCount(run.found)}</td>
      <td>{figure(run.harvest30, 2)}</td>
      <td>{formatCount(run.input_tokens + run.output_tokens)}</td>
      <td>
        <Status live={false} ok={run.valid && !run.short}>
          {runState(run)}
        </Status>
        {!run.valid && run.problems.length > 0 && <span className={styles.problems}>{run.problems.join("; ")}</span>}
      </td>
    </tr>
  );
}

export interface RunsTableProps {
  runs: BenchmarkRunSummary[];
  /** The name of the run whose visit order is shown, or null. */
  chosen: string | null;
  onChoose: (name: string) => void;
}

/** The recorded runs, one row each. */
export default function RunsTable({ runs, chosen, onChoose }: RunsTableProps) {
  return (
    <ScrollRegion label={copy.table}>
      <table className={classNames(table.table, table.wide)}>
        <caption className="sr-only">{copy.caption}</caption>
        <thead>
          <tr>
            {copy.columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <RunRow key={run.name} run={run} chosen={run.name === chosen} onChoose={onChoose} />
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
