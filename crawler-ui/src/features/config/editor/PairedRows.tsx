/** Rows that edit two settings with one control. */
import { formatRounded } from "../../../shared/lib";
import RangeSlider from "../controls/RangeSlider";
import { changeMessages, editorMessages as copy } from "../messages";
import { llmShareOf } from "../presetModel";
import { isActive, validateField, type FieldRange } from "../settingsFields";
import { valuesOf, type EditorValues } from "./editorValues";
import styles from "./PairedRows.module.css";
import SettingRow from "./SettingRow";

const DEFAULT_STEP = 0.01;
const DECIMALS = 2;
const WHOLE = 100;

export interface PairedRowProps {
  pair: FieldRange;
  values: EditorValues;
}

/** What a row of two settings shows: both values as a list, one error, and a reset of both. */
function pairProps({ low, high }: FieldRange, values: EditorValues) {
  const first = valuesOf(low, values);
  const second = valuesOf(high, values);
  const setBoth = (lowValue: unknown, highValue: unknown) => {
    if (lowValue !== first.value) values.onChange(low.path, lowValue);
    if (highValue !== second.value) values.onChange(high.path, highValue);
  };
  return {
    first,
    second,
    setBoth,
    row: {
      value: [first.value, second.value],
      defaultValue: [first.defaultValue, second.defaultValue],
      saved: [first.saved, second.saved],
      changedWords: values.changedWords,
      error:
        values.errors?.[low.path] ??
        values.errors?.[high.path] ??
        validateField(low, first.value) ??
        validateField(high, second.value),
      onReset: () => {
        setBoth(first.defaultValue, second.defaultValue);
      },
    },
  };
}

/** Both cut-offs of a pair on one track; the thumbs cannot cross. */
export function RangeRow({ pair, values }: PairedRowProps) {
  const { low, high } = pair;
  const { first, second, setBoth, row } = pairProps(pair, values);
  const isPercent = low.unit === "%";
  const description = `${low.description} ${high.description}`;
  const field = {
    ...low,
    title: copy.pairTitle(low.title, high.title),
    description: isPercent ? `${description} ${copy.percentileScale}` : description,
  };
  return (
    <SettingRow
      {...row}
      field={field}
      active={isActive(low, values.draft)}
      onChange={row.onReset}
      control={(names) => (
        <RangeSlider
          {...names}
          low={Number(first.value)}
          high={Number(second.value)}
          min={low.minimum}
          max={high.maximum}
          step={low.step ?? DEFAULT_STEP}
          format={(value) => (isPercent ? changeMessages.percent(Math.round(value)) : formatRounded(value, DECIMALS))}
          invalid={Boolean(row.error)}
          lowLabel={low.title}
          highLabel={high.title}
          onChange={setBoth}
        />
      )}
    />
  );
}

/** Two weights that always make 100 %: one slider from pure NLP to pure LLM. */
export function SplitRow({ pair, values }: PairedRowProps) {
  const { first, second, setBoth, row } = pairProps(pair, values);
  const share = llmShareOf(first.value, second.value);
  return (
    <SettingRow
      {...row}
      field={{ ...pair.low, title: copy.splitTitle, description: copy.splitDescription }}
      onChange={row.onReset}
      control={({ labelledBy, describedBy }) => (
        <div className={styles.share}>
          <input
            type="range"
            min={0}
            max={WHOLE}
            step={1}
            value={share}
            aria-labelledby={labelledBy}
            aria-describedby={describedBy}
            aria-valuetext={copy.splitSpoken(share)}
            className={styles.track}
            onChange={(event) => {
              const llm = Number(event.target.value);
              setBoth(WHOLE - llm, llm);
            }}
          />
          <div className={styles.ends}>
            <span>{copy.pureNlp}</span>
            <span>{copy.pureLlm}</span>
          </div>
          <div className={styles.value}>{changeMessages.shares(share)}</div>
        </div>
      )}
    />
  );
}
