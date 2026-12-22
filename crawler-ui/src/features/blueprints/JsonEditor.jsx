import { getTheme } from "../../theme";

const theme = getTheme();
const { text, background } = theme.colors;

/** The blueprint as raw JSON. */
export default function JsonEditor({ value, onChange }) {
  return (
    <div style={{ marginTop: 16 }}>
      <label htmlFor="bp-json" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
        Blueprint JSON
      </label>
      <textarea
        id="bp-json"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        style={{
          width: "100%",
          minHeight: 520,
          padding: 12,
          resize: "vertical",
          lineHeight: 1.6,
          fontSize: 13,
          fontFamily: theme.typography.fontMono,
          background: background.panel,
          color: text.primary,
          border: `1px solid ${theme.colors.control}`,
          borderRadius: theme.radii.sm,
        }}
      />
    </div>
  );
}
