import { useState } from "react";
import { Button } from "../../../shared/ui";
import { ChangeList } from "../ChangeList";
import { RadioCards } from "../controls/RadioCards";
import { activePreset, HEADER_PRESETS, type HeaderPreset, type HeaderValues } from "../headerPresets";
import { presetChanges } from "../presetModel";
import type { SettingsValues } from "../settingsValues";
import styles from "./HeaderPresets.module.css";
import { headerMessages as copy } from "./panelMessages";

const CARDS = HEADER_PRESETS.map(({ name, about }) => ({ value: name, title: name, text: about }));

interface PreviewProps {
  preset: HeaderPreset;
  fetch: SettingsValues;
  onApply: () => void;
  onCancel: () => void;
}

/** The fields a set would change in the draft. */
function Preview({ preset: { name, values }, fetch, onApply, onCancel }: PreviewProps) {
  const changes = presetChanges({ fetch: values }, { fetch });
  return (
    <div role="region" aria-label={copy.preview(name)} className={styles.preview}>
      <p>{changes.length === 0 ? copy.inUse(name) : copy.changes(name, changes.length)}</p>
      {changes.length > 0 ? <ChangeList changes={changes} /> : null}
      <div className={styles.actions}>
        {changes.length > 0 ? (
          <Button variant="primary" onClick={onApply}>
            {copy.apply}
          </Button>
        ) : null}
        <Button variant="quiet" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </div>
  );
}

export interface HeaderPresetsProps {
  /** The draft's `fetch` section. */
  fetch: SettingsValues;
  onApply: (values: HeaderValues) => void;
}

/**
 * Ready-made header sets. Choosing one opens a preview of the fields it would change; nothing
 * reaches the draft until it is applied, and Save still decides what sticks.
 */
export default function HeaderPresets({ fetch, onApply }: HeaderPresetsProps) {
  const [pending, setPending] = useState<string | null>(null);
  const current = activePreset(fetch);
  const chosen = HEADER_PRESETS.find(({ name }) => name === pending);
  const close = () => {
    setPending(null);
  };
  return (
    <div className={styles.sets}>
      <p className={styles.title}>{copy.title}</p>
      <RadioCards label={copy.title} cards={CARDS} value={pending ?? current?.name ?? null} onChange={setPending} />
      {chosen ? (
        <Preview
          preset={chosen}
          fetch={fetch}
          onApply={() => {
            onApply(chosen.values);
            close();
          }}
          onCancel={close}
        />
      ) : null}
      <p className={styles.current}>
        {current ? copy.using(current.name) : copy.custom}
        {copy.fineTune}
      </p>
    </div>
  );
}
