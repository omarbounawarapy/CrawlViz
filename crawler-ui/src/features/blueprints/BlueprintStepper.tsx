import { getTheme } from "../../theme";
import { STEPS, stepOf } from "./blueprintSteps";

const { text, accent } = getTheme().colors;

/** The form's steps; one that holds a field with an error is marked. */
export default function BlueprintStepper({ step, errors, onStep }) {
  const stepHasError = (id) => errors.some((e) => stepOf(e.id) === id);
  return (
    <nav aria-label="Blueprint steps" style={{ margin: "14px 0 4px", overflowX: "auto" }}>
      <ol style={{ listStyle: "none", display: "flex", gap: 4, minWidth: "min-content" }}>
        {STEPS.map(([id, name], i) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === step ? "step" : undefined}
              onClick={() => onStep(id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                minHeight: 40,
                padding: "0 12px",
                background: "transparent",
                borderTop: "none",
                borderLeft: "none",
                borderRight: "none",
                borderBottom: `2px solid ${id === step ? text.primary : "transparent"}`,
                whiteSpace: "nowrap",
                fontSize: 14,
                fontWeight: id === step ? 600 : 500,
                color: id === step ? text.primary : text.secondary,
              }}
            >
              <span className="num" style={{ fontSize: 12, color: text.muted }}>
                {i + 1}
              </span>
              {name}
              {stepHasError(id) && (
                <svg width="9" height="9" viewBox="0 0 9 9" role="img" aria-label="has errors">
                  <path d="M4.5 0.5 8.5 8.5H0.5Z" fill={accent.red} />
                </svg>
              )}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
