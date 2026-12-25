import { getTheme } from "../../theme";
import { ScrollRegion } from "../common";
import FieldControl from "./controls/FieldControl";
import { ValueSource } from "./ValueSource";
import { stageName } from "./pipelineNames";
import { getIn } from "./settingsValues";

const theme = getTheme();

// One row per pipeline, one column per setting, instead of N identical rows.
export default function PipelinesTable({ fields, draft, defaults, saved, onChange, errors, changedWords }) {
  const rows = [];
  fields.forEach((f) => {
    let row = rows.find((r) => r.name === f.group);
    if (!row) {
      row = { name: f.group, cells: {} };
      rows.push(row);
    }
    row.cells[f.key] = f;
  });
  const cols = [...new Set(fields.map((f) => f.key))];
  const th = {
    textAlign: "left",
    fontSize: 13,
    fontWeight: 600,
    padding: "6px 8px 6px 0",
    color: theme.colors.text.secondary,
  };
  return (
    <ScrollRegion label="Pipelines settings table">
      <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 8 }}>
        <thead>
          <tr>
            <th scope="col" style={th}>
              Pipeline
            </th>
            {cols.map((c) => (
              <th scope="col" key={c} style={th}>
                {fields.find((f) => f.key === c).title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} style={{ borderTop: `1px solid ${theme.colors.rowBorder}` }}>
              <th scope="row" style={{ padding: "8px 8px 8px 0", fontSize: 14, fontWeight: 400, textAlign: "left" }}>
                {stageName(r.name)}
              </th>
              {cols.map((c) => {
                const f = r.cells[c];
                if (!f) return <td key={c} />;
                const v = getIn(draft, f.path);
                return (
                  <td key={c} style={{ padding: "6px 8px 6px 0" }}>
                    <FieldControl
                      field={f}
                      name={`${stageName(r.name)} ${f.title.toLowerCase()}`}
                      value={v}
                      onChange={(nv) => onChange(f.path, nv)}
                      id={`${f.path}`}
                      error={errors[f.path]}
                    />
                    <ValueSource
                      value={v}
                      saved={getIn(saved, f.path)}
                      defaultValue={getIn(defaults, f.path)}
                      changedWords={changedWords}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
