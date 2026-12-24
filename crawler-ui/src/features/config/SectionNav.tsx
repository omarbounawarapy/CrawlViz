import { Field, Select } from "../../shared/ui";
import styles from "./SectionNav.module.css";

export interface ConfigSection {
  slug: string;
  name: string;
}

export interface SectionPickerProps {
  entries: readonly ConfigSection[];
  current: ConfigSection;
  onOpen: (slug: string) => void;
}

/**
 * Narrow screens swap the side index for this select. Choosing opens the section, and the hint
 * says so before the choice is made (WCAG 3.2.2).
 */
export function SectionPicker({ entries, current, onOpen }: SectionPickerProps) {
  return (
    <Field label="Section" hint="Choosing a section opens it." id="config-section" className={styles.picker}>
      <Select
        value={current.slug}
        onChange={(event) => {
          onOpen(event.target.value);
        }}
      >
        {entries.map((entry) => (
          <option key={entry.slug} value={entry.slug}>
            {entry.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export interface SectionIndexProps extends SectionPickerProps {
  /** No section is current while a search shows rows from all of them. */
  searching: boolean;
}

/** The side index of sections. */
export function SectionIndex({ entries, current, searching, onOpen }: SectionIndexProps) {
  return (
    <nav aria-label="Configuration sections" className={styles.index}>
      <ul className={styles.list}>
        {entries.map((entry) => (
          <li key={entry.slug}>
            <a
              href={`#/config/${entry.slug}`}
              aria-current={!searching && entry.slug === current.slug ? "page" : undefined}
              className={styles.link}
              onClick={(event) => {
                event.preventDefault();
                onOpen(entry.slug);
              }}
            >
              {entry.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
