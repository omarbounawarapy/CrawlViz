import { useId, isValidElement, cloneElement } from "react";
import { getTheme } from "../../theme";

const theme = getTheme();
const { text, background, accent } = theme.colors;

// Shared form atoms for the plate pages. Same tokens as Page.jsx; every
// control keeps the global focus ring (never set `outline: none` here).

// The border is a control boundary, so it keeps 3:1 against the page (WCAG 1.4.11).
// minHeight, not height: text spacing overrides must not clip the value (1.4.12).
const control = {
  width: "100%",
  minHeight: 34,
  padding: "0 10px",
  fontSize: 14,
  background: background.panel,
  color: text.primary,
  border: `1px solid ${theme.colors.control}`,
  borderRadius: theme.radii.sm,
};
const invalidBorder = { border: `1px solid ${accent.red}` };

/** A labelled field. Pass `error` to show the plum message under the control. The hint
 *  or the error is tied to the control with aria-describedby, so it is read with it. */
export function Field({ label, hint, error, id, children }) {
  const auto = useId();
  const fieldId = id || auto;
  const describedBy = error ? `${fieldId}-err` : hint ? `${fieldId}-hint` : undefined;
  return (
    <div style={{ marginBottom: 14, minWidth: 0 }}>
      <label
        htmlFor={fieldId}
        style={{ display: "block", fontSize: 13, fontWeight: 600, color: text.primary, marginBottom: 4 }}
      >
        {label}
      </label>
      {(() => {
        const a = { id: fieldId, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy };
        if (typeof children === "function") return children(a);
        return isValidElement(children) ? cloneElement(children, a) : children;
      })()}
      {hint && !error && (
        <div id={`${fieldId}-hint`} style={{ fontSize: 13, color: text.muted, marginTop: 4 }}>
          {hint}
        </div>
      )}
      {error && (
        <div id={`${fieldId}-err`} style={{ fontSize: 13, color: accent.red, marginTop: 4 }}>
          {error}
        </div>
      )}
    </div>
  );
}

export function TextInput({ invalid, style, ...rest }) {
  return <input {...rest} style={{ ...control, ...(invalid ? invalidBorder : null), ...style }} />;
}

export function Select({ invalid, style, children, ...rest }) {
  return (
    <select {...rest} style={{ ...control, cursor: "pointer", ...(invalid ? invalidBorder : null), ...style }}>
      {children}
    </select>
  );
}
