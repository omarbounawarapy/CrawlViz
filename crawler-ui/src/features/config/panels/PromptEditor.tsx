import { useId, useState } from "react";
import { Button, TextArea } from "../../../shared/ui";
import { estimateTokens, lineDiff, type DiffLine } from "../promptModel";
import styles from "./PromptEditor.module.css";
import { promptMessages as copy } from "./promptMessages";
import text from "./PromptText.module.css";

const SIGNS: Record<DiffLine["kind"], string> = { add: "+ ", del: "- ", same: "  " };

function Difference({ before, after }: { before: string; after: string }) {
  return (
    <figure>
      <figcaption className="sr-only">{copy.diffCaption}</figcaption>
      <pre className={text.text}>
        {lineDiff(before, after).map((line, index) => (
          <span key={index} data-kind={line.kind} className={text.line}>
            {SIGNS[line.kind]}
            {line.text}
          </span>
        ))}
      </pre>
    </figure>
  );
}

export interface PromptEditorProps {
  title: string;
  note: string;
  value: string;
  builtin: string;
  onChange: (value: string) => void;
}

/** One part of the prompt that can be edited, with its size, what changed and the way back. */
export function PromptEditor({ title, note, value, builtin, onChange }: PromptEditorProps) {
  const [showsChanges, setShowsChanges] = useState(false);
  const id = useId();
  const isChanged = value !== builtin;
  return (
    <div className={styles.block}>
      <label htmlFor={id} className={styles.title}>
        {title}
      </label>
      <p id={`${id}-note`} className={styles.note}>
        {note}
      </p>
      <TextArea
        code
        rows={5}
        id={id}
        value={value}
        aria-describedby={`${id}-note ${id}-size`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <div className={styles.tools}>
        <span id={`${id}-size`} className={styles.size}>
          {copy.size(value.length, estimateTokens(value))}
        </span>
        <Button
          variant="quiet"
          disabled={!isChanged}
          aria-expanded={showsChanges && isChanged}
          onClick={() => {
            setShowsChanges(!showsChanges);
          }}
        >
          {copy.showChanges}
        </Button>
        <Button
          variant="quiet"
          disabled={!isChanged}
          aria-label={copy.restoreName(title)}
          onClick={() => {
            onChange(builtin);
          }}
        >
          {copy.restore}
        </Button>
      </div>
      {showsChanges && isChanged ? <Difference before={builtin} after={value} /> : null}
    </div>
  );
}
