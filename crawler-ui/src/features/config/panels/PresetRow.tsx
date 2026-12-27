import { useState } from "react";
import { Button, ConfirmButton } from "../../../shared/ui";
import { ChangeList } from "../ChangeList";
import type { SettingChange } from "../presetModel";
import { presetMessages as copy } from "./presetMessages";
import styles from "./PresetsPanel.module.css";

export interface PresetRowProps {
  /** The name it is shown under. */
  name: string;
  about?: string;
  /** What it would change in the draft. */
  changes: SettingChange[];
  onApply: () => void;
  onExport: () => void;
  /** Left out for a built-in preset. */
  onDelete?: () => void;
}

/** One preset with what can be done with it. */
export function PresetRow({ name, about, changes, onApply, onExport, onDelete }: PresetRowProps) {
  const [showsChanges, setShowsChanges] = useState(false);
  return (
    <li className={styles.preset}>
      <span className={styles.name}>
        {name}
        {about ? <span className={styles.about}>{about}</span> : null}
      </span>
      {/* Names start with the visible words, so speech input can say what is on screen (WCAG 2.5.3). */}
      <Button
        variant="quiet"
        aria-expanded={showsChanges}
        aria-label={copy.whatChangesIn(name)}
        onClick={() => {
          setShowsChanges(!showsChanges);
        }}
      >
        {copy.whatChanges}
      </Button>
      <Button aria-label={copy.applyName(name)} onClick={onApply}>
        {copy.apply}
      </Button>
      <Button variant="quiet" aria-label={copy.exportName(name)} onClick={onExport}>
        {copy.export}
      </Button>
      {onDelete ? (
        <ConfirmButton
          label={copy.delete}
          confirmLabel={copy.confirmDelete}
          aria-label={copy.deleteName(name)}
          onConfirm={onDelete}
        />
      ) : null}
      {showsChanges ? (
        <div className={styles.changes}>
          {changes.length > 0 ? <ChangeList label={copy.changesBy(name)} changes={changes} /> : copy.noChanges}
        </div>
      ) : null}
    </li>
  );
}
