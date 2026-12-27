import { Button, Status, Tabs, TextInput } from "../../shared/ui";
import type { EditorDraft } from "./editorDraft";
import styles from "./EditorToolbar.module.css";
import { toolbarMessages as copy } from "./messages";
import type { BlueprintEditor } from "./useBlueprintEditor";

const NAME_ID = "bp-file-name";
const VIEWS = [
  ["form", copy.form],
  ["json", copy.json],
] as const;

export interface EditorToolbarProps {
  /** Ties the form or JSON switch to its panel. */
  tabsId: string;
  editor: BlueprintEditor;
  draft: EditorDraft;
}

/** The open blueprint's name, the form or JSON switch, and Save; it stays on screen while the form scrolls. */
export function EditorToolbar({ tabsId, editor, draft }: EditorToolbarProps) {
  const { edit, errorFor, dirty, status } = editor;
  const isNew = draft.file === null;
  return (
    <div className={styles.toolbar}>
      {isNew ? (
        <span className={styles.naming}>
          <label htmlFor={NAME_ID}>{copy.fileName}</label>
          <TextInput
            id={NAME_ID}
            invalid={errorFor(NAME_ID) !== undefined}
            placeholder={copy.fileNameExample}
            value={draft.newName}
            onChange={(event) => {
              edit({ newName: event.target.value });
            }}
          />
        </span>
      ) : (
        <span className={styles.name}>{draft.file}</span>
      )}
      <Tabs id={tabsId} label={copy.view} value={draft.tab} onChange={editor.switchTab} options={VIEWS} />
      <span className={styles.state}>
        {dirty && !isNew && <span>{copy.unsaved}</span>}
        {status && <Status ok={status.ok}>{status.text}</Status>}
      </span>
      <Button variant="primary" onClick={editor.save} disabled={editor.saving}>
        {isNew ? copy.create : copy.save}
      </Button>
    </div>
  );
}
