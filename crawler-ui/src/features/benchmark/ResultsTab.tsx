import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { Explain, TabPanel, Tabs } from "../../shared/ui";
import { SectionTitle } from "../common";
import { fetchBenchmarkCurves } from "./api";
import ArmLabel from "./ArmLabel";
import { armLine } from "./armLines";
import { armsIn } from "./arms";
import styles from "./Benchmark.module.css";
import CurveTable from "./CurveTable";
import HarvestChart from "./HarvestChart";
import Loading from "./Loading";
import { resultsMessages as copy } from "./messages";
import type { BenchmarkCurves } from "./replies";
import resultStyles from "./ResultsTab.module.css";
import SummaryTable from "./SummaryTable";

const TABS_ID = "grade";
/** The lowest label that counts as a find. */
const THRESHOLDS = [
  ["1", copy.everyRelevant],
  ["2", copy.targetOnly],
] as const;
type Threshold = (typeof THRESHOLDS)[number][0];

function LineKey({ arms }: { arms: string[] }) {
  return (
    <ul aria-label={copy.lineKey} className={resultStyles.key}>
      {arms.map((arm) => {
        const { stroke, width, dash } = armLine(arm);
        return (
          <li key={arm}>
            <svg width="26" height="8" aria-hidden="true">
              <line x1="0" x2="26" y1="4" y2="4" stroke={stroke} strokeWidth={width} strokeDasharray={dash} />
            </svg>
            <span>
              <ArmLabel id={arm} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Results({ curves }: { curves: BenchmarkCurves }) {
  const arms = armsIn(curves.series);
  if (arms.length === 0) return <p className={styles.note}>{copy.noRuns}</p>;
  return (
    <>
      <SectionTitle>{copy.harvest}</SectionTitle>
      <p className={styles.note}>
        <Explain text={copy.harvestHelp} /> {copy.shortHelp}
      </p>
      <HarvestChart series={curves.series} />
      <LineKey arms={arms} />
      <CurveTable series={curves.series} />
      <SectionTitle>{copy.summary}</SectionTitle>
      <SummaryTable {...curves} />
    </>
  );
}

// Mounted once per threshold, so the figures of one never stand under the name of the other.
function ThresholdResults({ threshold }: { threshold: Threshold }) {
  const state = useApiResource(threshold, (signal) => fetchBenchmarkCurves(Number(threshold), signal));
  return <Loading state={state}>{(curves) => <Results curves={curves} />}</Loading>;
}

/** How much each arm finds for the pages it fetches, and at what cost. */
export default function ResultsTab() {
  const [threshold, setThreshold] = useState<Threshold>("1");
  return (
    <>
      <Tabs id={TABS_ID} label={copy.threshold} value={threshold} onChange={setThreshold} options={THRESHOLDS} />
      <TabPanel tabsId={TABS_ID} value={threshold}>
        <ThresholdResults key={threshold} threshold={threshold} />
      </TabPanel>
    </>
  );
}
