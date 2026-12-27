import styles from "./FieldValue.module.css";
import { specimenMessages as copy } from "./messages";
import { itemText, parsedCell, textOf } from "./storedRecord";

const isObject = (value: unknown) => typeof value === "object" && value !== null;

/** One stored field, read-only: a list as a list, structured data as JSON, the rest as text. */
export function FieldValue({ cell }: { cell: unknown }) {
  const parsed = parsedCell(cell);
  const isList = Array.isArray(parsed);
  if (isList ? parsed.length === 0 : !isObject(parsed) && textOf(cell) === "") {
    return <span className={styles.empty}>{copy.empty}</span>;
  }
  if (isList && !isObject(parsed[0])) {
    return (
      <ul className={styles.list}>
        {parsed.map((item, index) => (
          <li key={index}>{itemText(item)}</li>
        ))}
      </ul>
    );
  }
  if (isObject(parsed)) return <pre className={styles.json}>{JSON.stringify(parsed, null, 2)}</pre>;
  return <p className={styles.text}>{textOf(cell)}</p>;
}
