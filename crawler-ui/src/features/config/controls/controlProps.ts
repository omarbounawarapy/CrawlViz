import type { SettingField } from "../settingsFields";

/** How a control is named and described: by the row around it, or by `name` where there is none. */
export interface ControlNames {
  id?: string;
  /** Names the control in a table cell, where no visible label does. */
  name?: string;
  /** Id of the visible label. */
  labelledBy?: string;
  describedBy?: string;
}

/** What every control of a setting gets; each reads the value as its widget stores it. */
export interface ControlProps extends ControlNames {
  field: SettingField;
  value: unknown;
  /** The value in the saved settings. */
  saved?: unknown;
  invalid?: boolean;
  onChange: (value: unknown) => void;
}
