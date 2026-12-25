import { Button, Chip, Field, Select } from "../../shared/ui";
import { PROFILES, profileFields } from "./blueprintFormat";
import { extractionMessages as copy } from "./messages";
import styles from "./ProfileExtraction.module.css";

const FIELDS_ID = "bp-profile-fields";

export interface ProfileChoice {
  profileId: string;
  /** The profile's fields to keep. */
  profileChecklist: string[];
}

export interface ProfileExtractionProps extends ProfileChoice {
  onChange: (choice: ProfileChoice) => void;
}

/** Extraction fields taken from a known site's profile. */
export function ProfileExtraction({ profileId, profileChecklist, onChange }: ProfileExtractionProps) {
  const fields = profileFields(profileId);
  const keepsAll = profileChecklist.length === fields.length;
  const keep = (names: string[]) => {
    onChange({ profileId, profileChecklist: names });
  };

  return (
    <div>
      <Field label={copy.profile} hint={copy.profileHint}>
        <Select
          value={profileId}
          onChange={(event) => {
            onChange({ profileId: event.target.value, profileChecklist: profileFields(event.target.value) });
          }}
        >
          {[...PROFILES].map(([id, { label }]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <div className={styles.heading}>
        <span id={FIELDS_ID}>{copy.fieldsToKeep}</span>
        <Button
          variant="quiet"
          onClick={() => {
            keep(keepsAll ? [] : fields);
          }}
        >
          {keepsAll ? copy.clearAll : copy.selectAll}
        </Button>
      </div>
      <div role="group" aria-labelledby={FIELDS_ID} className={styles.fields}>
        {fields.map((name) => {
          const isKept = profileChecklist.includes(name);
          return (
            <Chip
              key={name}
              pressed={isKept}
              onClick={() => {
                keep(isKept ? profileChecklist.filter((each) => each !== name) : [...profileChecklist, name]);
              }}
            >
              {name}
            </Chip>
          );
        })}
      </div>
    </div>
  );
}
