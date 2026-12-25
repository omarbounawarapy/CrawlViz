import { getTheme } from "../../theme";
import { GRADE_NAMES, gradeName } from "./labels";

const { text, relevance } = getTheme().colors;

const FILLS = ["var(--color-row-rule)", relevance.ramp[2], relevance.mark];

export default function VisitOrder({ run }) {
  // One cell per fetched page, in fetch order: the visit order is the result.
  const found = run.labels.reduce((a, l) => a + (l >= 1 ? 1 : 0), 0);
  const hits = run.labels.map((l, i) => (l >= 1 ? i + 1 : null)).filter((i) => i != null);
  const page = (i) => {
    try {
      return decodeURIComponent(run.sequence[i] ?? "");
    } catch {
      return run.sequence[i] ?? "";
    }
  };
  return (
    <>
      <p style={{ fontSize: 13, color: text.secondary, margin: "8px 0" }}>
        {found} relevant of {run.labels.length} fetched
        {run.replay_misses ? ` · ${run.replay_misses} replay cache misses` : ""}
        {run.short ? " · stopped well short of the budget, do not average with full reps" : ""}
      </p>
      <div
        role="img"
        style={{ display: "flex", flexWrap: "wrap", gap: 2 }}
        aria-label={`Visit order, one cell per fetched page. ${hits.length ? `Relevant at positions ${hits.join(", ")}` : "No relevant page"}.`}
      >
        {run.labels.map((l, i) => (
          <span
            key={i}
            title={`${i + 1}. ${page(i)}: ${gradeName(l)}`}
            style={{
              width: 14,
              height: 14,
              boxSizing: "border-box",
              background: FILLS[l],
              border:
                l === 2 ? `2px solid ${text.primary}` : l === 0 ? `1px solid ${getTheme().colors.control}` : "none",
            }}
          />
        ))}
      </div>
      <ul
        aria-label="Cell key"
        style={{
          listStyle: "none",
          padding: 0,
          display: "flex",
          flexWrap: "wrap",
          gap: 14,
          margin: "8px 0",
          fontSize: 12,
          color: text.muted,
        }}
      >
        {[0, 1, 2].map((l) => (
          <li key={l}>
            <span
              aria-hidden="true"
              style={{
                display: "inline-block",
                width: 10,
                height: 10,
                boxSizing: "border-box",
                background: FILLS[l],
                marginRight: 5,
                border:
                  l === 2 ? `2px solid ${text.primary}` : l === 0 ? `1px solid ${getTheme().colors.control}` : "none",
              }}
            />
            {GRADE_NAMES[l]}
          </li>
        ))}
      </ul>
      <details>
        <summary style={{ fontSize: 13, cursor: "pointer" }}>Visit order as a list</summary>
        <ol style={{ fontSize: 13, paddingLeft: 28, margin: "6px 0", maxHeight: 240, overflow: "auto" }}>
          {run.labels.map((l, i) => (
            <li key={i} style={{ wordBreak: "break-all" }}>
              {page(i)}: {gradeName(l)}
            </li>
          ))}
        </ol>
      </details>
      <details>
        <summary style={{ fontSize: 13, cursor: "pointer" }}>Manifest and settings</summary>
        <pre style={{ fontSize: 12, overflow: "auto" }}>
          {JSON.stringify({ manifest: run.manifest, settings: run.settings }, null, 2)}
        </pre>
      </details>
    </>
  );
}
