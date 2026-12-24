import { getTheme } from "../../theme";
import { Button, Field, Select } from "../common";
import { Chip } from "../../shared/ui";
import { PROFILES } from "./blueprintModel";

const { text } = getTheme().colors;

/** Extraction fields taken from a known site's profile. */
export default function ProfileExtraction({ profileId, checklist, onProfileChange, onChecklistChange }) {
  const fields = PROFILES[profileId]?.fields || [];
  const toggle = (f) => onChecklistChange(checklist.includes(f) ? checklist.filter((x) => x !== f) : [...checklist, f]);
  const toggleAll = () => onChecklistChange(checklist.length === fields.length ? [] : [...fields]);

  return (
    <div>
      <Field label="Site profile" hint="Selectors and transforms are filled in for you.">
        {(a) => (
          <Select
            {...a}
            value={profileId}
            onChange={(e) => {
              onProfileChange(e.target.value);
              onChecklistChange([...PROFILES[e.target.value].fields]);
            }}
          >
            {Object.entries(PROFILES).map(([id, p]) => (
              <option key={id} value={id}>
                {p.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: text.primary }} id="bp-profile-fields">
          Fields to keep
        </span>
        <Button variant="quiet" onClick={toggleAll}>
          {checklist.length === fields.length ? "Clear all" : "Select all"}
        </Button>
      </div>
      <div role="group" aria-labelledby="bp-profile-fields" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {fields.map((f) => (
          <Chip key={f} pressed={checklist.includes(f)} onClick={() => toggle(f)}>
            {f}
          </Chip>
        ))}
      </div>
    </div>
  );
}
