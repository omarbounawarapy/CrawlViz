/**
 * The config feature's public surface (ARCH-2). Other areas import from here and never from
 * a file inside this folder.
 *
 * `GlossaryScope` fills the shared Term and Explain with the backend glossary. `useCrawlCost`
 * stays here: it prices a crawl from the config feature's own cost model and sample
 * page, which `shared/` may not import.
 */
export { default as GlossaryScope } from "./GlossaryScope";
export { default as SettingsEditor } from "./editor/SettingsEditor";
export { useCrawlCost } from "./crawlCost";
export { buildFields, buildSections, sectionSlug, validateField, type SettingField } from "./settingsFields";
export { buildPatch, getIn, isEmptyPatch, setIn, withPatch } from "./settingsValues";
export { presetChanges, shown } from "./presetModel";
export { loadSettings } from "./loadSettings";
export type { ChangedWords } from "./editor/changedWords";
