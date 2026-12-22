import { getTheme } from "../../theme";
import { stateLabel } from "../../utils/formatters";

const theme = getTheme();

export default function StateBadge({ state }) {
  // Light chip with ink text, and a swatch of the state's own fill: the text
  // never sits on the dark ramp, so contrast holds for every state.
  const color = theme.colors.text.primary;
  const fill = theme.colors.background.border;
  const swatch = theme.colors.state[state] || "transparent";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: theme.typography.size.xxs,
        color,
        fontFamily: theme.typography.fontMono,
        padding: "2px 7px",
        borderRadius: theme.radii.sm,
        background: fill,
        letterSpacing: theme.typography.letterSpacing.wide,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 9,
          height: 9,
          borderRadius: "50%",
          background: swatch,
          border: `1px solid ${theme.colors.state.label[state] || theme.colors.text.muted}`,
        }}
      />
      {stateLabel(state)}
    </span>
  );
}
