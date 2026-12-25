import { classNames } from "../../shared/ui";
import { ScrollRegion } from "../common";
import { armName, armsIn } from "./arms";
import styles from "./Benchmark.module.css";
import table from "./FigureTable.module.css";
import { figure } from "./labels";
import { resultsMessages as copy } from "./messages";
import type { ArmCurves } from "./replies";

const ROW_STEP = 10;

/** The first k, then every tenth. */
const tableRows = (maxK: number) => [
  1,
  ...Array.from({ length: Math.floor(maxK / ROW_STEP) }, (_, index) => (index + 1) * ROW_STEP),
];

/** The curves as numbers: what the chart shows on hover, for keyboard and screen readers. */
export default function CurveTable({ series }: { series: ArmCurves }) {
  const arms = armsIn(series);
  const maxK = Math.max(0, ...Object.values(series).map(({ points }) => points.length));
  return (
    <details>
      <summary className={styles.summary}>{copy.curvesAsTable}</summary>
      <ScrollRegion label={copy.curvesTable}>
        <table className={classNames(table.table, table.wide)}>
          <caption className="sr-only">{copy.curvesCaption}</caption>
          <thead>
            <tr>
              <th scope="col">k</th>
              {arms.map((arm) => (
                <th scope="col" key={arm}>
                  {armName(arm)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableRows(maxK).map((k) => (
              <tr key={k}>
                <th scope="row">{k}</th>
                {arms.map((arm) => (
                  <td key={arm}>{figure(series[arm]?.points[k - 1]?.mean, 2)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </details>
  );
}
