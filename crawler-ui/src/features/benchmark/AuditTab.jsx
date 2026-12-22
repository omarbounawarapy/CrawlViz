import { useState } from "react";
import { fetchAudit } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { Tabs, TabPanel } from "../common";
import Annotator from "./Annotator";
import Loading from "./Loading";

const { text } = getTheme().colors;

export default function AuditTab() {
  const [annotator, setAnnotator] = useState("1");
  return (
    <>
      <p style={{ fontSize: 14, color: text.secondary, maxWidth: "62ch" }}>
        Label each page without seeing the judge's answer. Keys 0, 1, 2 answer and move to the next item; Tab moves
        between items; arrow keys change an answer; Backspace clears. Answers are saved as you go, separately from the
        original audit_filled.tsv. Annotator 2 labels the first 50 items only.
      </p>
      <Tabs
        id="annot"
        label="Annotator"
        value={annotator}
        onChange={setAnnotator}
        options={[
          ["1", "Annotator 1"],
          ["2", "Annotator 2"],
        ]}
      />
      <TabPanel tabsId="annot" value={annotator}>
        <AnnotatorItems key={annotator} annotator={annotator} />
      </TabPanel>
    </>
  );
}

// Mounted once per annotator, so the items shown are never the ones loaded for the other: the audit is blind.
function AnnotatorItems({ annotator }) {
  const state = useApiResource(annotator, (signal) => fetchAudit(annotator, signal));
  return <Loading state={state}>{(d) => <Annotator data={d} annotator={annotator} />}</Loading>;
}
