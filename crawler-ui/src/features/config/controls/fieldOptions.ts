import type { SettingField } from "../settingsFields";

/** The choices of a setting, each with its label; a plain word is its own label. */
export const fieldOptions = ({ options = [] }: SettingField): { label: string; value: unknown }[] =>
  options.map((option) => (typeof option === "string" ? { label: option, value: option } : option));
