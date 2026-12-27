/** Which sections an editor shows, and the rows of one section. */
import type { IntentGroup } from "../intentGroups";
import { editorMessages as copy } from "../messages";
import { groupBySection, matches, rangeOf, type FieldRange, type SettingField } from "../settingsFields";

const RANGE = "range";
const SPLIT = "split";

/** What a person asked to see. */
export interface EditorView {
  query: string;
  showAdvanced: boolean;
  /** Only this section, unless a search looks across all of them. */
  section?: string;
  sectionOrder: string[];
  /** Settings another control edits; a search still finds them. */
  hiddenPaths: string[];
}

export type EditorSection = [name: string, fields: SettingField[]];

export function visibleSections(fields: SettingField[], view: EditorView): EditorSection[] {
  const { query, showAdvanced, section, sectionOrder, hiddenPaths } = view;
  const visible = query
    ? fields.filter((field) => matches(field, query))
    : fields.filter(({ advanced, path }) => (showAdvanced || !advanced) && !hiddenPaths.includes(path));
  const sections = groupBySection(visible, sectionOrder);
  return section && !query ? sections.filter(([name]) => name === section) : sections;
}

/** Why there is nothing to show. */
export function emptyReason(fields: SettingField[], { query, section, showAdvanced }: EditorView): string {
  if (query) return copy.noMatch(query);
  const own = fields.filter((field) => field.section === section);
  const isAllAdvanced = !showAdvanced && own.length > 0 && own.every(({ advanced }) => advanced);
  return section && isAllAdvanced ? copy.allAdvanced(section) : copy.nothing;
}

export type RowContent =
  | { kind: "single"; field: SettingField }
  | { kind: typeof RANGE; field: SettingField; pair: FieldRange }
  | { kind: typeof SPLIT; field: SettingField; pair: FieldRange };

/** A row, and the heading above it when it is the first of its group. */
export type EditorRow = RowContent & { heading?: Pick<IntentGroup, "title"> & Partial<IntentGroup> };

/** The rows of a section's fields: two settings that are drawn as one control make one row. */
function pairedRows(fields: SettingField[]): RowContent[] {
  return fields.flatMap((field): RowContent[] => {
    const split = rangeOf(field, fields, SPLIT);
    const range = rangeOf(field, fields, RANGE);
    if (split === null || range === null) return [];
    if (split) return [{ kind: SPLIT, field, pair: split }];
    return [range ? { kind: RANGE, field, pair: range } : { kind: "single", field }];
  });
}

/** The rows of a section, by group when it has groups; what no group names comes last. */
export function editorRows(fields: SettingField[], groups: IntentGroup[] | undefined): EditorRow[] {
  const rows = pairedRows(fields);
  if (!groups) return rows;
  const grouped = new Set(groups.flatMap(({ paths }) => paths));
  const withHeading = (members: RowContent[], heading: EditorRow["heading"]) =>
    members.map((row, index): EditorRow => (index === 0 ? { ...row, heading } : row));
  return [
    ...groups.flatMap((group) =>
      withHeading(
        rows.filter(({ field }) => group.paths.includes(field.path)),
        group,
      ),
    ),
    ...withHeading(
      rows.filter(({ field }) => !grouped.has(field.path)),
      { title: copy.otherSettings },
    ),
  ];
}
