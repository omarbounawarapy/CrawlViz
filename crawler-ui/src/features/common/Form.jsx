import { useEffect, useId, useRef, useState, isValidElement, cloneElement } from "react";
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

const BTN = {
  minHeight: 30,
  padding: "0 12px",
  fontSize: 13,
  fontWeight: 600,
  borderRadius: theme.radii.md,
  whiteSpace: "nowrap",
};

/** variant: outline (default) | primary | danger | quiet */
export function Button({ variant = "outline", armed, style, ...rest }) {
  const v = {
    outline: { background: "transparent", color: text.primary, border: `1px solid ${text.primary}` },
    primary: { background: text.primary, color: background.panel, border: `1px solid ${text.primary}` },
    // Plum is for the armed, about-to-destroy state only (same as Stop crawl).
    danger: {
      background: armed ? accent.red : "transparent",
      color: armed ? "var(--color-on-plum)" : text.primary,
      border: `1px solid ${armed ? accent.red : text.primary}`,
    },
    quiet: {
      background: "transparent",
      color: text.secondary,
      border: "1px solid transparent",
      textDecoration: "underline",
      padding: "0 4px",
    },
  }[variant];
  const off = rest.disabled
    ? {
        color: text.muted,
        border: `1px solid ${background.border}`,
        background: "transparent",
        cursor: "not-allowed",
        textDecoration: "none",
      }
    : null;
  return <button type="button" {...rest} style={{ ...BTN, ...v, ...off, ...style }} />;
}

/**
 * A destructive action that needs two presses: the first arms it and says what the second
 * will do, the second runs it (WCAG 3.3.4). It stays armed until it is pressed, loses
 * focus, or Escape is pressed; there is no timer to race (2.2.1).
 */
export function ConfirmButton({ label, confirmLabel, onConfirm, ...rest }) {
  const [armed, setArmed] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (armed) ref.current?.focus();
  }, [armed]);
  return (
    <Button
      {...rest}
      ref={ref}
      variant="danger"
      armed={armed}
      aria-label={armed ? `${confirmLabel}. Press again to confirm, Escape to cancel` : rest["aria-label"]}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
      onBlur={() => setArmed(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && armed) {
          e.preventDefault();
          setArmed(false);
        }
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
