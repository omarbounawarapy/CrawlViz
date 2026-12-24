import { getIn, presetChanges, type SettingField } from "../config";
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
  if (changes.length === 0) return <p className={styles.none}>Every setting is at its built-in default.</p>;
  const isSaved = (path: string) => JSON.stringify(getIn(draft, path)) === JSON.stringify(getIn(saved, path));
  return (
    <details className={styles.details}>
      <summary>
        {changes.length === 1 ? "One setting differs" : `${String(changes.length)} settings differ`} from the built-in
        defaults
      </summary>
      <ul>
        {changes.map(({ path, label, fromText, toText }) => (
          <li key={path}>
            {label}: {toText} ({isSaved(path) ? "saved" : "this run"}, default {fromText})
          </li>
        ))}
      </ul>
    </details>
  );
}
