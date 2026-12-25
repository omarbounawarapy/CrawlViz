import { getTheme } from "../../theme";

const { accent } = getTheme().colors;

/** What to fix before saving; each line takes the reader to its field. */
export default function ErrorSummary({ errors, onFocusField }) {
  return (
    <div role="alert" style={{ padding: "12px 0", borderBottom: `1px solid ${accent.red}` }}>
      <p style={{ fontSize: 14, fontWeight: 600, color: accent.red, marginBottom: 6 }}>
        {errors.length === 1 ? "1 thing to fix before saving" : `${errors.length} things to fix before saving`}
      </p>
      <ul style={{ listStyle: "none" }}>
        {errors.map((e, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => onFocusField(e.id)}
              style={{
                background: "none",
                border: "none",
                padding: "4px 0",
                minHeight: 28,
                fontSize: 14,
                color: accent.red,
                textDecoration: "underline",
                textAlign: "left",
              }}
            >
              {e.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
