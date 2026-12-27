import { Fragment, useMemo, type ReactNode } from "react";
import { Button, Explain } from "../../../shared/ui";
import { EmptyState, SectionTitle } from "../../common";
import type { IntentGroup } from "../intentGroups";
import { editorMessages as copy } from "../messages";
import { isActive, sectionSlug, validateField, type SettingField } from "../settingsFields";
import type { SettingsValues } from "../settingsValues";
import { editorRows, emptyReason, visibleSections, type EditorRow, type EditorView } from "./editorRows";
import { valuesOf, type EditorValues } from "./editorValues";
import { RangeRow, SplitRow } from "./PairedRows";
import PipelinesTable from "./PipelinesTable";
import SettingRow from "./SettingRow";
import styles from "./SettingsEditor.module.css";

const NO_PATHS: string[] = [];
const PIPELINES = "pipelines";

/** Draws something from the live draft. */
export type DraftView = (draft: SettingsValues) => ReactNode;
type ByName<Value> = Partial<Record<string, Value>>;

export interface SettingsEditorProps extends EditorValues, Partial<EditorView> {
  fields: SettingField[];
  onResetSection?: (name: string, fields: SettingField[]) => void;
  /** Opens a section from the results of a search. */
  onOpenSection?: (name: string) => void;
  /** What is drawn above the rows of a section, such as an example. */
  sectionExtras?: ByName<DraftView>;
  /** What is drawn under the row of a setting, by its path. */
  fieldExtras?: ByName<DraftView>;
  sectionHelp?: ByName<string>;
  groups?: ByName<IntentGroup[]>;
  /** What else decides a value, by its path. */
  notes?: ByName<string>;
}

function GroupHeading({ title, hint }: NonNullable<EditorRow["heading"]>) {
  return (
    <div className={styles.group}>
      <h3 className={styles["group-title"]}>{title}</h3>
      {hint ? <p className={styles["group-hint"]}>{hint}</p> : null}
    </div>
  );
}

interface RowProps {
  row: EditorRow;
  values: EditorValues;
  note?: string;
}

function Row({ row, values, note }: RowProps) {
  if (row.kind === "range") return <RangeRow pair={row.pair} values={values} />;
  if (row.kind === "split") return <SplitRow pair={row.pair} values={values} />;
  const { field } = row;
  const shown = valuesOf(field, values);
  return (
    <SettingRow
      {...shown}
      field={field}
      onChange={(value) => {
        values.onChange(field.path, value);
      }}
      error={values.errors?.[field.path] ?? validateField(field, shown.value)}
      active={isActive(field, values.draft)}
      changedWords={values.changedWords}
      note={note}
    />
  );
}

/**
 * The editor of the settings the schema lists, shared by the Configuration page, the settings
 * of one run and the panel for the running crawl. Whoever draws it owns the draft.
 */
export default function SettingsEditor({
  fields,
  draft,
  defaults,
  saved,
  onChange,
  errors,
  changedWords,
  query = "",
  showAdvanced = false,
  section,
  sectionOrder = NO_PATHS,
  hiddenPaths = NO_PATHS,
  onResetSection,
  onOpenSection,
  sectionExtras = {},
  fieldExtras = {},
  sectionHelp = {},
  groups = {},
  notes = {},
}: SettingsEditorProps) {
  const values = { draft, defaults, saved, onChange, errors, changedWords };
  const view = useMemo(
    () => ({ query, showAdvanced, section, sectionOrder, hiddenPaths }),
    [query, showAdvanced, section, sectionOrder, hiddenPaths],
  );
  const visible = useMemo(() => visibleSections(fields, view), [fields, view]);
  // A section whose every row is edited by its picture has no plain rows left.
  const isPictureOnly = visible.length === 0 && !query && section !== undefined && Boolean(sectionExtras[section]);
  const sections = isPictureOnly ? [[section, []] as const] : visible;
  if (sections.length === 0) return <EmptyState>{emptyReason(fields, view)}</EmptyState>;

  const rowsOf = (name: string, members: readonly SettingField[]) => {
    const extras = query ? null : sectionExtras[name]?.(draft);
    if (members.length > 0 && members.every(({ topKey, group }) => topKey === PIPELINES && group)) {
      return (
        <>
          {extras}
          <PipelinesTable fields={[...members]} values={values} />
        </>
      );
    }
    const rows = editorRows([...members], query ? undefined : groups[name]);
    // The pictures go above the first plain row, after the shares they read from.
    const firstPlain = rows.findIndex(({ kind }) => kind !== "split");
    return (
      <>
        {rows.map((row, index) => (
          <Fragment key={row.field.path}>
            {row.heading ? <GroupHeading {...row.heading} /> : null}
            {index === firstPlain ? extras : null}
            <Row row={row} values={values} note={notes[row.field.path]} />
            {query ? null : fieldExtras[row.field.path]?.(draft)}
          </Fragment>
        ))}
        {firstPlain === -1 ? extras : null}
      </>
    );
  };

  return sections.map(([name, members]) => {
    const titleId = `cfg-${sectionSlug(name)}`;
    const help = query ? undefined : sectionHelp[name];
    return (
      <section key={name} aria-labelledby={titleId}>
        <div className={styles.header}>
          <SectionTitle id={titleId}>{name}</SectionTitle>
          {query && onOpenSection ? (
            <Button
              variant="quiet"
              onClick={() => {
                onOpenSection(name);
              }}
            >
              {copy.openSection}
            </Button>
          ) : null}
          {!query && onResetSection ? (
            <Button
              variant="quiet"
              onClick={() => {
                onResetSection(name, [...members]);
              }}
            >
              {copy.resetSection}
            </Button>
          ) : null}
        </div>
        {help ? (
          <p className={styles.help}>
            <Explain text={help} />
          </p>
        ) : null}
        {rowsOf(name, members)}
      </section>
    );
  });
}
