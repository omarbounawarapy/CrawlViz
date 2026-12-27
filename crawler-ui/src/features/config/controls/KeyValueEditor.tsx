import { useId, useState, type FocusEvent } from "react";
import { Button, NumberField, TextInput } from "../../../shared/ui";
import { controlMessages as copy } from "../messages";
import type { ControlNames } from "./controlProps";
import styles from "./KeyValueEditor.module.css";

type EntryValue = string | number;
export type Entries = Record<string, EntryValue>;

/**
 * Which rows can change. "free": people choose the names, so a row can be added, renamed and
 * removed. "known": the crawler knows the names, and one that is left out keeps its value, so a
 * row can be added, and removed only while it is not saved. "fixed": every name is there.
 */
export type NamePolicy = "free" | "known" | "fixed";

interface EntryWords {
  /** What a name and a value are called: "Header" and "Value". */
  keyLabel: string;
  valueLabel: string;
  /** The values are numbers. */
  numeric?: boolean;
}

export interface KeyValueEditorProps extends Omit<ControlNames, "name">, EntryWords {
  value: Entries;
  saved?: Entries;
  names?: NamePolicy;
  onChange: (value: Entries) => void;
}

interface ValueBoxProps {
  id?: string;
  label?: string;
  value: EntryValue;
  numeric: boolean;
  onChange: (value: EntryValue) => void;
}

function ValueBox({ id, label, value, numeric, onChange }: ValueBoxProps) {
  if (!numeric) {
    return (
      <TextInput
        id={id}
        aria-label={label}
        value={value}
        className={styles.text}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    );
  }
  return (
    <NumberField
      id={id}
      aria-label={label}
      value={Number(value)}
      className={styles.number}
      onChange={(next) => {
        onChange(next ?? 0);
      }}
    />
  );
}

interface NewEntryProps extends EntryWords {
  onAdd: (name: string, value: EntryValue) => void;
}

/** The row a new entry is typed in. Its labels stay visible while it is filled in (WCAG 3.3.2). */
function NewEntry({ keyLabel, valueLabel, numeric = false, onAdd }: NewEntryProps) {
  const empty = numeric ? 0 : "";
  const [name, setName] = useState("");
  const [value, setValue] = useState<EntryValue>(empty);
  const valueId = useId();
  const add = () => {
    if (!name.trim()) return;
    onAdd(name.trim(), value);
    setName("");
    setValue(empty);
  };
  return (
    <div className={styles.entry}>
      <label className={styles.label}>
        {copy.newName(keyLabel)}
        <TextInput
          value={name}
          className={styles.name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </label>
      <div className={styles.label}>
        <label htmlFor={valueId}>{valueLabel}</label>
        <ValueBox id={valueId} value={value} numeric={numeric} onChange={setValue} />
      </div>
      <Button onClick={add} aria-label={copy.addName(keyLabel)}>
        {copy.add}
      </Button>
    </div>
  );
}

const total = (entries: Entries) => Object.values(entries).reduce<number>((sum, value) => sum + Number(value), 0);

/** Rows of a name and a value. */
export default function KeyValueEditor({
  value: entries,
  saved = {},
  names = "free",
  onChange,
  id,
  labelledBy,
  describedBy,
  ...words
}: KeyValueEditorProps) {
  const { keyLabel, valueLabel, numeric = false } = words;
  const set = (name: string, value: EntryValue) => {
    onChange({ ...entries, [name]: value });
  };
  const remove = (name: string) => {
    onChange(Object.fromEntries(Object.entries(entries).filter(([key]) => key !== name)));
  };
  const rename = (name: string, event: FocusEvent<HTMLInputElement>) => {
    const renamed = event.target.value.trim();
    if (renamed === name) return;
    // An empty name, or one another row has, would lose a row: the old name comes back.
    if (!renamed || Object.hasOwn(entries, renamed)) event.target.value = name;
    else
      onChange(Object.fromEntries(Object.entries(entries).map(([key, kept]) => [key === name ? renamed : key, kept])));
  };
  return (
    <div id={id} role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} className={styles.editor}>
      {Object.entries(entries).map(([name, value]) => (
        <div key={name} className={styles.entry}>
          {names === "free" ? (
            <TextInput
              aria-label={`${keyLabel} ${name}`}
              defaultValue={name}
              className={styles.name}
              onBlur={(event) => {
                rename(name, event);
              }}
            />
          ) : (
            <span className={styles["fixed-name"]}>{name}</span>
          )}
          <ValueBox
            label={copy.valueFor(valueLabel, name)}
            value={value}
            numeric={numeric}
            onChange={(next) => {
              set(name, next);
            }}
          />
          {names === "free" || !Object.hasOwn(saved, name) ? (
            <Button
              variant="quiet"
              aria-label={copy.removeName(name)}
              onClick={() => {
                remove(name);
              }}
            >
              {copy.remove}
            </Button>
          ) : null}
        </div>
      ))}
      {names === "fixed" ? null : <NewEntry {...words} onAdd={set} />}
      {numeric ? <span className={styles.sum}>{copy.sum(total(entries), names === "known")}</span> : null}
    </div>
  );
}
