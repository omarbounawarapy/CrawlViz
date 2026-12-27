import { TabPanel, Tabs } from "../../shared/ui";
import { SectionTitle } from "../common";
import { withAddedFields } from "./blueprintForm";
import styles from "./ExtractionStep.module.css";
import type { StepProps } from "./formField";
import { ManualFields } from "./ManualFields";
import { extractionMessages as copy } from "./messages";
import { ProfileExtraction } from "./ProfileExtraction";
import { ProposeFields } from "./ProposeFields";

const TITLE_ID = "sec-extraction";
const TABS_ID = "bp-extract";
const MODES = [
  ["profile", copy.profile],
  ["manual", copy.manual],
] as const;

/** What is read from each page. */
export function ExtractionStep({ form, set, errorFor }: StepProps) {
  const { manualFields, extractionMode } = form;
  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      <div id="bp-extraction" tabIndex={-1} className={styles.mode}>
        <Tabs
          id={TABS_ID}
          label={copy.mode}
          value={extractionMode}
          options={MODES}
          onChange={(mode) => {
            set({ extractionMode: mode });
          }}
        />
      </div>
      <TabPanel tabsId={TABS_ID} value={extractionMode}>
        {extractionMode === "profile" ? (
          <ProfileExtraction profileId={form.profileId} profileChecklist={form.profileChecklist} onChange={set} />
        ) : (
          <>
            <ProposeFields
              seedUrl={form.seeds[0]?.url}
              provider={form.llmType}
              model={form.llmModel}
              onAdd={(added) => {
                set({ manualFields: withAddedFields(manualFields, added) });
              }}
            />
            <ManualFields
              fields={manualFields}
              errorFor={errorFor}
              onChange={(fields) => {
                set({ manualFields: fields });
              }}
            />
          </>
        )}
      </TabPanel>
    </section>
  );
}
