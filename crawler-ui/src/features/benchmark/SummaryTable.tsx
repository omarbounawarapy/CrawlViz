import { formatCount } from "../../shared/lib";
import { classNames } from "../../shared/ui";
import { ScrollRegion } from "../common";
import ArmLabel from "./ArmLabel";
import { armsIn } from "./arms";
import table from "./FigureTable.module.css";
import { figure, NOT_AVAILABLE } from "./labels";
import { resultsMessages as copy } from "./messages";
import type { ArmCurve, BenchmarkCurves, CurvePoint } from "./replies";

/** The budgets the arms are compared at, in fetched pages. */
const CHECKPOINTS = [10, 30, 50];
const DIGITS = 2;

function meanWithInterval(point: CurvePoint | undefined): string {
  if (point?.mean == null) return NOT_AVAILABLE;
  const mean = figure(point.mean, DIGITS);
  return point.ci95 == null ? mean : copy.withInterval(mean, figure(point.ci95, DIGITS));
}

interface ArmRowProps {
  arm: string;
  curve: ArmCurve;
  validity: BenchmarkCurves["validity"][string] | undefined;
}

function ArmRow({ arm, curve, validity }: ArmRowProps) {
  return (
    <tr>
      <th scope="row">
        <ArmLabel id={arm} />
      </th>
      <td>{formatCount(curve.runs)}</td>
      {CHECKPOINTS.map((k) => (
        <td key={k}>{meanWithInterval(curve.points[k - 1])}</td>
      ))}
      <td>{figure(curve.rel_per_call, DIGITS)}</td>
      <td>{figure(curve.rel_per_1k_tokens, DIGITS)}</td>
      <td>
        {formatCount(validity?.valid ?? 0)} / {formatCount(validity?.invalid ?? 0)}
      </td>
      <td>{formatCount(curve.short)}</td>
    </tr>
  );
}

const COLUMNS = [
  copy.arm,
  copy.runs,
  ...CHECKPOINTS.map(copy.atCheckpoint),
  copy.perCall,
  copy.perThousandTokens,
  copy.validity,
  copy.short,
];

/** Each arm at the compared budgets, what its answers cost, and how many of its runs count. */
export default function SummaryTable({ series, validity }: BenchmarkCurves) {
  return (
    <ScrollRegion label={copy.summaryTable}>
      <table className={classNames(table.table, table.wide)}>
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {armsIn(series).map((arm) => {
            const curve = series[arm];
            return curve && <ArmRow key={arm} arm={arm} curve={curve} validity={validity[arm]} />;
          })}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
