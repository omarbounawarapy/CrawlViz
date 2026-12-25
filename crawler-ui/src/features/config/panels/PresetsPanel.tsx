import { SectionTitle } from "../../common";
import { ChangeList } from "../ChangeList";
import { Notice } from "../Notice";
import { presetChanges } from "../presetModel";
import type { SettingsValues } from "../settingsValues";
import { presetMessages as copy } from "./presetMessages";
import { PresetRow } from "./PresetRow";
import styles from "./PresetsPanel.module.css";
import { SettingsFiles } from "./SettingsFiles";
import { usePresets, type PresetsContext } from "./usePresets";

const TITLE_ID = "cfg-presets";

export interface PresetsPanelProps extends PresetsContext {
  /** The stored settings, which the draft is compared with. */
  saved: SettingsValues;
}

/**
 * Named presets, and settings files to export and import. A preset or a file goes into the draft
 * and changes only the fields it names; nothing is stored until the page's Save.
 */
export default function PresetsPanel({ saved, ...context }: PresetsPanelProps) {
  const { draft, fields } = context;
  const { presets, status, apply, remove, download, ...files } = usePresets(context);
  const unsaved = presetChanges(draft, saved, fields);

  const group = (title: string, list: Record<string, SettingsValues> = {}, canDelete = false) =>
    Object.keys(list).length > 0 ? (
      <div className={styles.group}>
        <h3 className={styles.kind}>{title}</h3>
        <ul className={styles.list}>
          {Object.entries(list).map(([key, values]) => {
            // A built-in preset is listed under the name its goal card uses; a saved one keeps its own.
            const name = presets?.labels[key] ?? key;
            return (
              <PresetRow
                key={key}
                name={name}
                about={presets?.descriptions[key]}
                changes={presetChanges(values, draft, fields)}
                onApply={() => {
                  apply(values, name);
                }}
                onExport={() => void download(key)}
                onDelete={canDelete ? () => void remove(key) : undefined}
              />
            );
          })}
        </ul>
      </div>
    ) : null;

  return (
    <section aria-labelledby={TITLE_ID}>
      <SectionTitle id={TITLE_ID}>{copy.title}</SectionTitle>
      {group(copy.builtIn, presets?.builtin)}
      {group(copy.yours, presets?.user, true)}
      <SettingsFiles {...files} />
      {status ? <Notice status={status} /> : null}
      {unsaved.length > 0 ? (
        <>
          <h3 className={styles.unsaved}>{copy.notSaved}</h3>
          <ChangeList label={copy.unsavedList} changes={unsaved} />
        </>
      ) : null}
    </section>
  );
}
