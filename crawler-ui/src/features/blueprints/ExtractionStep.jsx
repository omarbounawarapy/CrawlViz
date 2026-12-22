import { SectionTitle, TabPanel, Tabs } from "../common";
import ManualFields from "./ManualFields";
import ProfileExtraction from "./ProfileExtraction";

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
          <ManualFields
            fields={form.manualFields}
            onChange={(manualFields) => set({ manualFields })}
            errorFor={errorFor}
          />
        )}
      </TabPanel>
    </section>
  );
}
