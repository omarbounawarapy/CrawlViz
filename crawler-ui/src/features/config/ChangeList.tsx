import styles from "./ChangeList.module.css";
import type { SettingChange } from "./presetModel";

export interface ChangeListProps {
  changes: SettingChange[];
  /** Names the list where no heading does. */
  label?: string;
}

/** Each changed setting with its value before and after. */
export function ChangeList({ changes, label }: ChangeListProps) {
  return (
    <ul aria-label={label} className={styles.list}>
      {changes.map((change) => (
        <li key={change.path}>
          {change.label}: <span className={styles.before}>{change.fromText}</span> → {change.toText}
        </li>
      ))}
    </ul>
  );
}
