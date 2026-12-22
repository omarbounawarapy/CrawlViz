import { getTheme } from "../../theme";

const theme = getTheme();

const ICONS = {
  start: (
    <>
      <path d="M3.5 3v8" />
      <path d="M11 3 6 7l5 4z" />
    </>
  ),
  back: <path d="M9.5 3 4.5 7l5 4z" />,
  play: <path d="M4.5 3 11 7l-6.5 4z" />,
  pause: (
    <>
      <path d="M4.5 3v8" />
      <path d="M9.5 3v8" />
    </>
  ),
  forward: <path d="M4.5 3 9.5 7l-5 4z" transform="translate(1 0)" />,
  live: (
    <>
      <path d="M3 3 8 7l-5 4z" />
      <path d="M11 3v8" />
    </>
  ),
};

export default function TransportButton({ label, icon, onClick, disabled, pressed }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      style={{
        minWidth: 30,
        minHeight: 30,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        borderRadius: theme.radii.md,
        border: `1px solid ${disabled ? theme.colors.background.border : theme.colors.text.primary}`,
        background: pressed ? theme.colors.text.primary : "transparent",
        color: pressed ? theme.colors.background.panel : disabled ? theme.colors.text.muted : theme.colors.text.primary,
        padding: 0,
      }}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 14 14"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {ICONS[icon]}
      </svg>
    </button>
  );
}
