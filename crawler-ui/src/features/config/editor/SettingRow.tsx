import { useId } from "react";
import { getTheme } from "../../theme";
import FieldControl from "./controls/FieldControl";
import { Button, Explain, Hint } from "../../shared/ui";
import { ValueSource } from "./ValueSource";
import { badgeStyle } from "./settingsStyle";
import { sameValue } from "./settingsValues";

const theme = getTheme();

// Widgets that are not a native form control: the row's label names them with aria-labelledby,
// since <label for> can only point at an input, select or textarea.
const NON_NATIVE = new Set(["segmented", "stepper", "headers", "stringmap", "weights", "limit"]);

/** One setting: its label, badges, description, error and control. `control` replaces the schema's own;
 *  `note` says what else decides the value, such as the blueprint. */
export default function SettingRow({
  field,
  value,
  defaultValue,
  saved,
  onChange,
  error,
  active = true,
  control,
  changedWords,
  note,
}) {
  const id = useId();
  const labelId = `${id}-label`;
  const descId = `${id}-desc`;
  const native = !control && !NON_NATIVE.has(field.widget);
  const modified = !sameValue(value, defaultValue);
  const hasDesc = Boolean(field.description || field.effect || note || !active);
  const errId = `${id}-err`;
  // The error is read with the control, after its description.
  const describedBy = [hasDesc && descId, error && errId].filter(Boolean).join(" ") || undefined;
  return (
    <div
      className="setting-row"
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 24,
        padding: "11px 0",
        borderBottom: `1px solid ${theme.colors.rowBorder}`,
      }}
    >
      <div style={{ minWidth: 0 }}>
        {/* Badges sit beside the label, not in it: a button inside a label would become the label's control. */}
        <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: "0 8px" }}>
          <label
            id={labelId}
            htmlFor={native ? id : undefined}
            style={{ fontSize: 14, color: theme.colors.text.primary }}
          >
            {field.title}
          </label>
          {field.apply === "live" && (
            <Hint text="Can be changed while a crawl runs">
              <span style={badgeStyle}>live</span>
            </Hint>
          )}
          {field.advanced && <span style={badgeStyle}>advanced</span>}
          <ValueSource value={value} saved={saved} defaultValue={defaultValue} changedWords={changedWords} />
        </div>
        {hasDesc && (
          <div id={descId}>
            {/* An inactive row keeps full-contrast text and says why it does nothing (no fading: WCAG 1.4.3). */}
            {!active && (
              <div style={{ fontSize: 13, fontWeight: 600, color: theme.colors.text.secondary, marginTop: 2 }}>
                Not used with the current settings.
              </div>
            )}
            {note && (
              <div style={{ fontSize: 13, fontWeight: 600, color: theme.colors.text.secondary, marginTop: 2 }}>
                {note}
              </div>
            )}
            {field.description && (
              <div style={{ fontSize: 13, color: theme.colors.text.muted, marginTop: 2, maxWidth: "58ch" }}>
                <Explain text={field.description} />
              </div>
            )}
            {field.effect && (
              <div style={{ fontSize: 13, color: theme.colors.text.secondary, marginTop: 2, maxWidth: "58ch" }}>
                <span style={{ color: theme.colors.text.muted }}>Effect: </span>
                <Explain text={field.effect} />
              </div>
            )}
          </div>
        )}
        {error && (
          <div id={errId} role="alert" style={{ fontSize: 13, color: theme.colors.accent.red, marginTop: 4 }}>
            {error}
          </div>
        )}
        {modified && (
          <Button variant="quiet" style={{ marginTop: 2, padding: 0 }} onClick={() => onChange(defaultValue ?? null)}>
            Reset to default
          </Button>
        )}
      </div>
      <div className="setting-control" style={{ flexShrink: 0, maxWidth: "100%" }}>
        {control ? (
          control(labelId, describedBy)
        ) : (
          <FieldControl
            field={field}
            value={value}
            saved={saved}
            onChange={onChange}
            id={id}
            error={error}
            labelledBy={labelId}
            describedBy={describedBy}
          />
        )}
      </div>
    </div>
  );
}
