import { SectionTitle } from "../common";
import { TabPanel, Tabs } from "../../shared/ui";
import ManualFields from "./ManualFields";
import ProfileExtraction from "./ProfileExtraction";
import ProposeFields from "./ProposeFields";
import { withAddedFields } from "./blueprintModel";

/** What is read from each page. */
export default function ExtractionStep({ form, set, errorFor }) {
  return (
    <section aria-labelledby="sec-extraction">
      <SectionTitle id="sec-extraction">Extraction</SectionTitle>
      <div id="bp-extraction" tabIndex={-1} style={{ marginBottom: 12 }}>
        <Tabs
          id="bp-extract"
          label="Extraction mode"
          value={form.extractionMode}
          onChange={(extractionMode) => set({ extractionMode })}
          options={[
            ["profile", "Site profile"],
            ["manual", "Manual fields"],
          ]}
        />
      </div>
      <TabPanel tabsId="bp-extract" value={form.extractionMode}>
        {form.extractionMode === "profile" ? (
          <ProfileExtraction
            profileId={form.profileId}
            checklist={form.profileChecklist}
            onProfileChange={(profileId) => set({ profileId })}
            onChecklistChange={(profileChecklist) => set({ profileChecklist })}
          />
        ) : (
          <>
            <ProposeFields
              seedUrl={form.seeds[0]?.url}
              provider={form.llmType}
              model={form.llmModel}
              onAdd={(added) => set({ manualFields: withAddedFields(form.manualFields, added) })}
            />
            <ManualFields
              fields={form.manualFields}
              onChange={(manualFields) => set({ manualFields })}
              errorFor={errorFor}
            />
          </>
        )}
      </TabPanel>
    </section>
  );
}
