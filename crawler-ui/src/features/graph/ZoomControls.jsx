import { getTheme } from "../../theme";
import { formatPercent } from "../../shared/lib";
import { ZOOM_MAX, ZOOM_MIN } from "./graphConstants";

const theme = getTheme();

// ── Zoom utility: step in and out, fit everything, centre on the selection ──
const ZOOM_ICONS = {
  in: (
    <>
      <path d="M3 8h10" />
      <path d="M8 3v10" />
    </>
  ),
  out: <path d="M3 8h10" />,
  fit: (
    <>
      <path d="M2.5 6V2.5H6" />
      <path d="M10 2.5h3.5V6" />
      <path d="M13.5 10v3.5H10" />
      <path d="M6 13.5H2.5V10" />
    </>
  ),
  focus: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.5v3" />
      <path d="M8 11.5v3" />
      <path d="M1.5 8h3" />
      <path d="M11.5 8h3" />
    </>
  ),
};

function ZoomButton({ label, icon, onClick, disabled, shortcut }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      style={{
        minWidth: 30,
        minHeight: 30,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 0,
        borderRadius: theme.radii.md,
        background: "transparent",
        border: `1px solid ${disabled ? theme.colors.background.border : theme.colors.text.primary}`,
        color: disabled ? theme.colors.text.muted : theme.colors.text.primary,
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {ZOOM_ICONS[icon]}
      </svg>
    </button>
  );
}

export default function ZoomControls({ k, canFocus, onIn, onOut, onFit, onFocus }) {
  return (
    <div
      role="group"
      aria-label="Zoom"
      className="graph-zoom"
      style={{
        position: "absolute",
        right: 16,
        bottom: 16,
        zIndex: 5,
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 4,
        background: theme.colors.background.panel,
        border: `1px solid ${theme.colors.background.border}`,
        borderRadius: theme.radii.lg,
        padding: 6,
        fontFamily: theme.typography.fontMono,
      }}
    >
      <output
        className="num"
        aria-label="Zoom level"
        style={{ fontSize: 12, textAlign: "center", color: theme.colors.text.secondary, padding: "2px 0 4px" }}
      >
        {formatPercent(k)}
      </output>
      <ZoomButton label="Zoom in" icon="in" shortcut="+" onClick={onIn} disabled={k >= ZOOM_MAX * 0.99} />
      <ZoomButton label="Zoom out" icon="out" shortcut="-" onClick={onOut} disabled={k <= ZOOM_MIN * 1.01} />
      <ZoomButton label="Fit the whole graph" icon="fit" shortcut="0" onClick={onFit} />
      <ZoomButton
        label="Centre on the selected page"
        icon="focus"
        shortcut="F"
        onClick={onFocus}
        disabled={!canFocus}
      />
    </div>
  );
}
