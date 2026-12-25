import { getIn, presetChanges, type SettingField } from "../config";
import { inUseMessages as copy } from "./messages";
import styles from "./RunSettingsInUse.module.css";

type Settings = Record<string, unknown>;

export interface RunSettingsInUseProps {
  draft: Settings;
  saved: Settings;
  defaults: Settings;
  /** The schema's fields, which say how a value reads. */
  fields: SettingField[];
}

/** The settings this run will use that are not the built-in defaults, and where each comes from. */
export function RunSettingsInUse({ draft, saved, defaults, fields }: RunSettingsInUseProps) {
  const changes = presetChanges(draft, defaults, fields);
  if (changes.length === 0) return <p className={styles.none}>{copy.none}</p>;
  const isSaved = (path: string) => JSON.stringify(getIn(draft, path)) === JSON.stringify(getIn(saved, path));
  return (
    <details className={styles.details}>
      <summary>{copy.differ(changes.length)}</summary>
      <ul>
        {changes.map(({ path, label, fromText, toText }) => (
          <li key={path}>{copy.setting(label, toText, isSaved(path), fromText)}</li>
        ))}
      </ul>
    </details>
  );
}
