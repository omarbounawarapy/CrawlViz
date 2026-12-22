import { getTheme } from "../../theme";
import { tryParse } from "./storedRecord";

const theme = getTheme();
const { text } = theme.colors;

/** One stored field, read-only. */
export default function FieldValue({ raw }) {
  if (raw == null || raw === "") return <span style={{ color: text.muted }}>Empty</span>;
  const parsed = tryParse(String(raw));
  const base = { margin: 0, fontSize: 14, lineHeight: 1.6, color: text.primary, wordBreak: "break-word" };
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return <span style={{ color: text.muted }}>Empty</span>;
    if (typeof parsed[0] === "object" && parsed[0] !== null) {
      return (
        <pre style={{ ...base, fontFamily: theme.typography.fontMono, fontSize: 13, whiteSpace: "pre-wrap" }}>
          {JSON.stringify(parsed, null, 2)}
        </pre>
      );
    }
    return (
      <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6 }}>
        {parsed.map((item, i) => (
          <li key={i} style={base}>
            {String(item)}
          </li>
        ))}
      </ul>
    );
  }
  if (parsed && typeof parsed === "object") {
    return (
      <pre style={{ ...base, fontFamily: theme.typography.fontMono, fontSize: 13, whiteSpace: "pre-wrap" }}>
        {JSON.stringify(parsed, null, 2)}
      </pre>
    );
  }
  return <p style={base}>{String(raw)}</p>;
}
