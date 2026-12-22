import { getTheme } from "../../theme";
import { Button } from "../common";

const { text } = getTheme().colors;

/** Asks, inline, before unsaved edits are dropped. */
export default function DiscardDialog({ onDiscard, onKeep }) {
  return (
    <div
      role="alertdialog"
      aria-label="Unsaved changes"
      aria-describedby="bp-discard-q"
      tabIndex={-1}
      ref={(el) => el?.focus()}
      style={{
        border: `1px solid ${text.primary}`,
        padding: "12px 14px",
        marginBottom: 20,
        display: "flex",
        gap: 12,
        alignItems: "center",
        flexWrap: "wrap",
      }}
    >
      <span id="bp-discard-q" style={{ fontSize: 14, flex: "1 1 240px" }}>
        You have unsaved changes. Discard them?
      </span>
      <Button variant="danger" onClick={onDiscard}>
        Discard changes
      </Button>
      <Button onClick={onKeep}>Keep editing</Button>
    </div>
  );
}
