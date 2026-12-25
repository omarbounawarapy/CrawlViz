import { Fragment, useMemo } from "react";
import { getTheme } from "../../theme";
import { SectionTitle, EmptyState } from "../common";
import { Button, Explain } from "../../shared/ui";
import { slug } from "./settingsStyle";
import { getIn } from "./settingsValues";
import { groupBySection, isActive, matches, rangeOf, validateField } from "./settingsFields";
import SettingRow from "./SettingRow";
import { RangeRow, SplitRow } from "./PairedRows";
import PipelinesTable from "./PipelinesTable";

const theme = getTheme();

// The heading of an intent group: what it is for, in one line.
function GroupHeading({ group }) {
  return (
    <div style={{ marginTop: 16, paddingTop: 10, borderTop: `1px solid ${theme.colors.rowBorder}` }}>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: "0 0 2px", color: theme.colors.text.primary }}>
        {group.title}
      </h3>
      {group.hint && <p style={{ fontSize: 13, color: theme.colors.text.muted, margin: "0 0 6px" }}>{group.hint}</p>}
    </div>
  );
}

/**
 * The schema-driven editor shared by the Configuration page and the
 * per-run override drawer. Fully controlled: the parent owns `draft`.
 *
 * @param {{
 *   fields: import("./settingsFields").SettingField[],
 *   draft: Record<string, unknown>,
 *   defaults: Record<string, unknown>,
 *   saved: Record<string, unknown>,
 *   onChange: (path: string, value: unknown) => void,
 *   errors?: Record<string, string | null | undefined>,
 *   query?: string,
 *   showAdvanced?: boolean,
 *   onResetSection?: (name: string, fields: import("./settingsFields").SettingField[]) => void,
 *   sectionExtras?: Record<string, (draft: Record<string, unknown>) => import("react").ReactNode>,
 *   fieldExtras?: Record<string, (draft: Record<string, unknown>) => import("react").ReactNode>,
 *   hiddenPaths?: string[],
 *   section?: string,
 *   sectionOrder?: string[],
 *   sectionHelp?: Record<string, string>,
 *   onOpenSection?: (name: string) => void,
 *   changedWords?: import("./changedWords").ChangedWords,
 *   notes?: Record<string, string>,
 *   groups?: Record<string, { title: string, hint?: string | null, paths: string[] }[]>,
 * }} props
 */
export default function SettingsEditor({
  fields,
  draft,
  defaults,
  saved,
  onChange,
  errors = {},
  query = "",
  showAdvanced = false,
  onResetSection,
  sectionExtras = {},
  fieldExtras = {},
  hiddenPaths = [],
  section,
  sectionOrder = [],
  sectionHelp = {},
  onOpenSection,
  groups = {},
  changedWords,
  notes = {},
}) {
  // Rows in group order, each group's first row tagged with the group. Searching is a flat list.
  function orderRows(list, name) {
    const spec = query ? null : groups[name];
    if (!spec) return list.map((f) => ({ f, group: null }));
    const out = [];
    const placed = new Set();
    spec.forEach((g) => {
      const rows = list.filter((f) => g.paths.includes(f.path));
      rows.forEach((f, i) => {
        placed.add(f.path);
        out.push({ f, group: i === 0 ? g : null });
      });
    });
    const rest = list.filter((f) => !placed.has(f.path));
    rest.forEach((f, i) => out.push({ f, group: i === 0 ? { title: "Other settings", hint: null } : null }));
    return out;
  }
  const sections = useMemo(() => {
    // An explainer that edits a field itself hides its plain row, except while searching.
    const visible = fields.filter(
      (f) => (showAdvanced || !f.advanced || query) && matches(f, query) && (query || !hiddenPaths.includes(f.path)),
    );
    const grouped = groupBySection(visible, sectionOrder);
    // A named section is shown alone, unless a search is looking across all of them.
    if (!section || query) return grouped;
    const shown = grouped.filter(([name]) => name === section);
    // A section whose every row is edited by its explainer has no plain rows left.
    return shown.length === 0 && sectionExtras[section] ? [[section, []]] : shown;
  }, [fields, query, showAdvanced, section, sectionOrder, hiddenPaths, sectionExtras]);

  // The explainer's pictures go above the first plain row, after any range or split rows
  // they read from (the NLP/LLM split sits above the strategy cards on Priority).
  function rowsWithExtras(list, name) {
    const extras = !query && sectionExtras[name] ? sectionExtras[name](draft) : null;
    const ordered = orderRows(list, name);
    const firstPlain = ordered.findIndex(({ f }) => rangeOf(f, list, "split") === undefined);
    const rows = ordered.map(({ f, group }, i) => {
      const row = renderRow(f, list);
      return (
        <Fragment key={`row-${f.path}`}>
          {group && <GroupHeading group={group} />}
          {i === firstPlain && extras}
          {row}
        </Fragment>
      );
    });
    return (
      <>
        {rows}
        {firstPlain === -1 && extras}
      </>
    );
  }

  function renderRow(f, list) {
    const split = rangeOf(f, list, "split");
    if (split === null) return null;
    if (split) {
      return (
        <SplitRow
          key={f.path}
          nlp={split.low}
          llm={split.high}
          draft={draft}
          defaults={defaults}
          saved={saved}
          onChange={onChange}
          errors={errors}
          changedWords={changedWords}
        />
      );
    }
    const pair = rangeOf(f, list);
    if (pair === null) return null;
    if (pair) {
      return (
        <RangeRow
          key={f.path}
          low={pair.low}
          high={pair.high}
          draft={draft}
          defaults={defaults}
          saved={saved}
          onChange={onChange}
          errors={errors}
          changedWords={changedWords}
        />
      );
    }
    return (
      <Fragment key={f.path}>
        <SettingRow
          field={f}
          value={getIn(draft, f.path)}
          defaultValue={getIn(defaults, f.path)}
          saved={getIn(saved, f.path)}
          onChange={(v) => onChange(f.path, v)}
          error={errors[f.path] ?? validateField(f, getIn(draft, f.path))}
          active={isActive(f, draft)}
          changedWords={changedWords}
          note={notes[f.path]}
        />
        {!query && fieldExtras[f.path]?.(draft)}
      </Fragment>
    );
  }

  if (sections.length === 0) {
    // Only advanced rows left: say so, instead of an empty page.
    const allAdvanced =
      !query &&
      section &&
      fields.some((f) => f.section === section && f.advanced) &&
      !fields.some((f) => f.section === section && !f.advanced);
    const reason = query
      ? `No setting matches “${query}”.`
      : allAdvanced
        ? `Every setting in ${section} is advanced. Turn on Advanced to see them.`
        : "Nothing to show in this section.";
    return <EmptyState>{reason}</EmptyState>;
  }
  return sections.map(([name, list]) => {
    const asTable = list.length > 0 && list.every((f) => f.group) && list.some((f) => f.topKey === "pipelines");
    return (
      <section key={name} aria-labelledby={slug(name)}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0 12px",
          }}
        >
          <SectionTitle id={slug(name)}>{name}</SectionTitle>
          {query && onOpenSection && (
            <Button variant="quiet" onClick={() => onOpenSection(name)}>
              Open section
            </Button>
          )}
          {!query && onResetSection && (
            <Button variant="quiet" onClick={() => onResetSection(name, list)}>
              Reset section
            </Button>
          )}
        </div>
        {!query && sectionHelp[name] && (
          <p style={{ fontSize: 14, color: theme.colors.text.secondary, maxWidth: "62ch", margin: "0 0 8px" }}>
            <Explain text={sectionHelp[name]} />
          </p>
        )}
        {asTable ? (
          <>
            {!query && sectionExtras[name]?.(draft)}
            <PipelinesTable
              fields={list}
              draft={draft}
              defaults={defaults}
              saved={saved}
              onChange={onChange}
              errors={errors}
              changedWords={changedWords}
            />
          </>
        ) : (
          <>{rowsWithExtras(list, name)}</>
        )}
      </section>
    );
  });
}
