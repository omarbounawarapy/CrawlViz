import { useState } from "react";
import { getTheme } from "../theme";

const theme = getTheme();

/** Stops the crawl, on a second press. */
export default function StopButton({ onStop }) {
  // Stopping a crawl is not undoable: the first click arms it, the second confirms. It stays
  // armed until pressed, blurred or cancelled with Escape: no timer to race (WCAG 2.2.1).
  const [armed, setArmed] = useState(false);
  const handleStop = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    onStop();
  };

  return (
    <button
      onClick={handleStop}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && armed) {
          e.preventDefault();
          setArmed(false);
        }
      }}
      aria-label={armed ? "Confirm stop. Press again to stop the crawl, Escape to cancel" : undefined}
      style={{
        minHeight: 30,
        padding: "0 12px",
        borderRadius: theme.radii.md,
        fontSize: 13,
        fontWeight: 600,
        background: armed ? theme.colors.accent.red : "transparent",
        color: armed ? "var(--color-on-plum)" : theme.colors.text.secondary,
        border: `1px solid ${armed ? theme.colors.accent.red : theme.colors.text.muted}`,
      }}
    >
      {armed ? "Confirm stop" : "Stop crawl"}
    </button>
  );
}
