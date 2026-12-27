import { ScrollRegion } from "../../common";
import FieldControl from "../controls/FieldControl";
import { editorMessages as copy } from "../messages";
import { stageName } from "../pipelineNames";
import type { SettingField } from "../settingsFields";
import { valuesOf, type EditorValues } from "./editorValues";
import styles from "./PipelinesTable.module.css";
import { ValueSource } from "./ValueSource";

interface PipelineCellProps {
  field: SettingField;
  stage: string;
  values: EditorValues;
}

function PipelineCell({ field, stage, values }: PipelineCellProps) {
  const { value, defaultValue, saved } = valuesOf(field, values);
  const error = values.errors?.[field.path];
  const errorId = `${field.path}-error`;
  return (
    <>
      <div className={styles.cell}>
        <FieldControl
          field={field}
          name={copy.cellName(stage, field.title)}
          value={value}
          onChange={(next) => {
            values.onChange(field.path, next);
          }}
          id={field.path}
          invalid={Boolean(error)}
          describedBy={error ? errorId : undefined}
        />
        <ValueSource value={value} saved={saved} defaultValue={defaultValue} changedWords={values.changedWords} />
      </div>
      {error ? (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </>
  );
}

export interface PipelinesTableProps {
  fields: SettingField[];
  values: EditorValues;
}

/** One row per pipeline and one column per setting, instead of as many equal rows as pipelines. */
export default function PipelinesTable({ fields, values }: PipelinesTableProps) {
  const pipelines = [...new Set(fields.map(({ group }) => group ?? ""))];
  const columns = new Map(fields.map(({ key, title }) => [key, title]));
  return (
    <ScrollRegion label={copy.pipelinesTable}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col" className={styles.column}>
              {copy.pipeline}
            </th>
            {[...columns].map(([key, title]) => (
              <th scope="col" key={key} className={styles.column}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pipelines.map((pipeline) => (
            <tr key={pipeline}>
              <th scope="row" className={styles.stage}>
                {stageName(pipeline)}
              </th>
              {[...columns.keys()].map((key) => {
                const field = fields.find((candidate) => candidate.group === pipeline && candidate.key === key);
                return (
                  <td key={key}>
                    {field ? <PipelineCell field={field} stage={stageName(pipeline)} values={values} /> : null}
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
