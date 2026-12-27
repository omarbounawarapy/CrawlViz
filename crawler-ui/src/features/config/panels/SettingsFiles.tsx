import { useRef, useState, type SyntheticEvent } from "react";
import { Button, Field, TextInput } from "../../../shared/ui";
import { presetMessages as copy } from "./presetMessages";
import styles from "./PresetsPanel.module.css";
import type { Presets } from "./usePresets";

export type SettingsFilesProps = Pick<Presets, "save" | "downloadSettings" | "downloadChanges" | "upload">;

/** Saves the stored settings as a preset, and takes settings out to a file and back in. */
export function SettingsFiles({ save, downloadSettings, downloadChanges, upload }: SettingsFilesProps) {
  const [name, setName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const submit = async () => {
    if (name.trim() && (await save(name.trim()))) setName("");
  };
  return (
    <div className={styles.files}>
      <form
        className={styles.form}
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label={copy.newName} className={styles.field}>
          <TextInput
            placeholder={copy.newExample}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        <Button type="submit" disabled={!name.trim()} className={styles.save}>
          {copy.save}
        </Button>
      </form>
      <div className={styles.actions}>
        <Button onClick={() => void downloadSettings()}>{copy.exportJson}</Button>
        <Button onClick={() => void downloadChanges()}>{copy.exportChanges}</Button>
        <Button onClick={() => fileInput.current?.click()}>{copy.importJson}</Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label={copy.importFile}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            // The same file can then be chosen again.
            event.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
