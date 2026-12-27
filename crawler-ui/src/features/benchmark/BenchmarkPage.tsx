/**
 * Benchmark: the experiment behind the crawler's cascade, in one place.
 * Overview (design, graph, hypotheses), Results (harvest@k), Runs (start and
 * inspect), Graph (the labelled frozen graph) and Audit (blind annotation).
 */
import { useState, type ComponentType } from "react";
import { TabPanel, Tabs } from "../../shared/ui";
import { Page } from "../common";
import AuditTab from "./AuditTab";
import styles from "./Benchmark.module.css";
import GraphTab from "./GraphTab";
import { pageMessages as copy } from "./messages";
import OverviewTab from "./OverviewTab";
import ResultsTab from "./ResultsTab";
import RunsTab from "./RunsTab";

const TABS_ID = "bench";
const COLUMN_WIDTH_PX = 820;

const SECTIONS = {
  overview: OverviewTab,
  results: ResultsTab,
  runs: RunsTab,
  graph: GraphTab,
  audit: AuditTab,
} satisfies Record<string, ComponentType>;
type Section = keyof typeof SECTIONS;

const TABS = (Object.keys(SECTIONS) as Section[]).map((section) => [section, copy[section]] as const);

export default function BenchmarkPage() {
  const [section, setSection] = useState<Section>("overview");
  const Content = SECTIONS[section];
  return (
    <Page title={copy.title} width={COLUMN_WIDTH_PX} lead={copy.lead}>
      <Tabs id={TABS_ID} label={copy.sections} value={section} onChange={setSection} options={TABS} />
      <div className={styles.sections}>
        <TabPanel tabsId={TABS_ID} value={section}>
          <Content />
        </TabPanel>
      </div>
    </Page>
  );
}
