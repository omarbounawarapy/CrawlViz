import { Button, Chip, Select, TextInput } from "../../shared/ui";
import { overrideMessages as copy } from "./messages";
import styles from "./RunOverrides.module.css";

const SEARCH_ID = "run-settings-search";
const SECTION_ID = "run-settings-section";

/** Which settings the panel shows. */
export interface ShownSettings {
  query: string;
  /** One section's name, or empty for all of them. */
  section: string;
  advanced: boolean;
}

export interface OverridesFilterProps {
  shown: ShownSettings;
  onChange: (shown: ShownSettings) => void;
  sections: string[];
  /** Takes back every change for this run; null when there is none. */
  onClear: (() => void) | null;
}

/** Finds a setting among all of them, by words or by section. */
export function OverridesFilter({ shown, onChange, sections, onClear }: OverridesFilterProps) {
  return (
    <div className={styles.filter}>
      <div className={styles.labelled}>
        <label htmlFor={SEARCH_ID}>{copy.search}</label>
        <TextInput
          id={SEARCH_ID}
          className={styles.search}
          type="search"
          placeholder={copy.searchExample}
          value={shown.query}
          onChange={(event) => {
            onChange({ ...shown, query: event.target.value });
          }}
        />
      </div>
      <div className={styles.labelled}>
        <label htmlFor={SECTION_ID}>{copy.section}</label>
        <Select
          id={SECTION_ID}
          className={styles.section}
          value={shown.section}
          onChange={(event) => {
            onChange({ ...shown, section: event.target.value });
          }}
        >
          <option value="">{copy.allSections}</option>
          {sections.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </div>
      <Chip
        pressed={shown.advanced}
        onClick={() => {
          onChange({ ...shown, advanced: !shown.advanced });
        }}
      >
        {copy.advanced}
      </Chip>
      <Button variant="quiet" disabled={onClear === null} onClick={onClear ?? undefined}>
        {copy.clear}
      </Button>
    </div>
  );
}
