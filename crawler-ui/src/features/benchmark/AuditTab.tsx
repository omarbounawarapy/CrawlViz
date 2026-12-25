import { useState } from "react";
import { useApiResource } from "../../shared/api";
import { TabPanel, Tabs } from "../../shared/ui";
import Annotator from "./Annotator";
import { fetchAudit } from "./api";
import shared from "./Benchmark.module.css";
import Loading from "./Loading";
import { auditMessages as copy } from "./messages";

const TABS_ID = "annot";
const ANNOTATORS = [
  ["1", copy.annotatorNumber("1")],
  ["2", copy.annotatorNumber("2")],
] as const;
type AnnotatorId = (typeof ANNOTATORS)[number][0];

// Mounted once per annotator, so the items shown are never the ones loaded for the other: the audit is blind.
function AnnotatorItems({ annotator }: { annotator: AnnotatorId }) {
  const state = useApiResource(annotator, (signal) => fetchAudit(annotator, signal));
  return <Loading state={state}>{({ items }) => <Annotator items={items} annotator={annotator} />}</Loading>;
}

/** The human audit of the judge: each annotator labels the sampled pages blind. */
export default function AuditTab() {
  const [annotator, setAnnotator] = useState<AnnotatorId>("1");
  return (
    <>
      <p className={shared.note}>{copy.lead}</p>
      <Tabs id={TABS_ID} label={copy.annotator} value={annotator} onChange={setAnnotator} options={ANNOTATORS} />
      <TabPanel tabsId={TABS_ID} value={annotator}>
        <AnnotatorItems key={annotator} annotator={annotator} />
      </TabPanel>
    </>
  );
}
