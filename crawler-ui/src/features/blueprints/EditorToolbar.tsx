import { getTheme } from "../../theme";
import { Button, Status, Tabs, TextInput } from "../../shared/ui";

const { text, background } = getTheme().colors;

/** The open blueprint's name, the form or JSON switch, and Save; it stays on screen while the form scrolls. */
export default function EditorToolbar({ editor }) {
  const { draft, edit, errorFor, switchTab, dirty, status, save, saving } = editor;
  const isNew = draft.file === null;
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 3,
        background: background.primary,
        padding: "8px 0",
        borderTop: `1px solid ${background.border}`,
        borderBottom: `1px solid ${background.border}`,
        display: "flex",
        gap: 12,
        alignItems: "center",
        flexWrap: "wrap",
      }}
    >
      {isNew ? (
        <span style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 220px", minWidth: 0 }}>
          <label htmlFor="bp-file-name" style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" }}>
            File name
          </label>
          <TextInput
            id="bp-file-name"
            invalid={!!errorFor("bp-file-name")}
            aria-invalid={!!errorFor("bp-file-name") || undefined}
            placeholder="e.g. my-topic.json"
            value={draft.newName}
            onChange={(e) => edit({ newName: e.target.value })}
            style={{ flex: 1, width: "auto", minWidth: 0 }}
          />
        </span>
      ) : (
        <span style={{ fontSize: 14, fontWeight: 600 }}>{draft.file}</span>
      )}
      <Tabs
        id="bp-view"
        label="Editor view"
        value={draft.tab}
        onChange={switchTab}
        options={[
          ["form", "Form"],
          ["json", "JSON"],
        ]}
      />
      <span style={{ flex: 1 }} />
      {dirty && !isNew && <span style={{ fontSize: 13, color: text.secondary }}>Unsaved changes</span>}
      {status && <Status ok={status.ok}>{status.text}</Status>}
      <Button variant="primary" onClick={save} disabled={saving}>
        {isNew ? "Create" : "Save"}
      </Button>
    </div>
  );
}
