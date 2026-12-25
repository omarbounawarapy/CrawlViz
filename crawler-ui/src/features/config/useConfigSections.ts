import { useMemo } from "react";
import type { ConfigSection } from "./SectionNav";
import { buildSections, groupBySection, sectionSlug, type SettingField, type SettingsSchema } from "./settingsFields";

export const START: ConfigSection = { name: "Start here", slug: "start" };
export const PRESETS: ConfigSection = { name: "Presets and files", slug: "presets" };
export const KEYS: ConfigSection = { name: "API keys", slug: "api-keys" };

/** The sections of the page in order, with the one the address asks for. */
export function useConfigSections(schema: SettingsSchema | null, fields: SettingField[], wanted?: string) {
  const { order, help, entries } = useMemo(() => {
    const guide = schema ? buildSections(schema) : [];
    const names = guide.map(({ name }) => name);
    // Every section with a setting is listed, so one whose settings are all advanced is named,
    // with the reason it is empty, rather than missing.
    const sections = groupBySection(fields, names).map(([name]) => ({ name, slug: sectionSlug(name) }));
    return {
      order: names,
      help: Object.fromEntries(guide.map((section) => [section.name, section.help])),
      entries: [START, ...sections, PRESETS, KEYS],
    };
  }, [schema, fields]);
  return { order, help, entries, current: entries.find(({ slug }) => slug === wanted) ?? START };
}
