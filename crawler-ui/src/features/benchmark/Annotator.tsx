import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button, Chip, classNames, Status } from "../../shared/ui";
import { SectionTitle } from "../common";
import styles from "./Annotator.module.css";
import AuditScore from "./AuditScore";
import LabelChoice from "./LabelChoice";
import { GRADES } from "./labels";
import { auditMessages as copy } from "./messages";
import type { AuditItem } from "./replies";
import useAuditAnswers, { type Answer } from "./useAuditAnswers";

const EXCERPT_LENGTH = 420;
const KEYS_ID = "audit-keys";

/** What each label means for the audited topic, the most relevant first. */
const RUBRIC = [
  ["2", "The ISI Ariana itself, or a page devoted to its programmes, departments or buildings."],
  [
    "1",
    "A degree-granting higher-education institution in Tunisia, the Tunisian system, its ministry, or a list of institutions. Not the target.",
  ],
  ["0", "Everything else. If the excerpt does not make Tunisia clear, 0."],
] as const;

function Rubric() {
  return (
    <>
      <SectionTitle>{copy.rubric}</SectionTitle>
      <dl className={styles.rubric}>
        {RUBRIC.map(([label, meaning]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

interface ItemProps {
  item: AuditItem;
  current: boolean;
  value: Answer;
  onAnswer: (value: Answer) => void;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
  ref: (element: HTMLLIElement | null) => void;
}

function Item({ item, current, value, onAnswer, onFocus, onKeyDown, ref }: ItemProps) {
  const titleId = `audit-${item.id}`;
  return (
    <li
      ref={ref}
      aria-current={current ? "true" : undefined}
      className={classNames(styles.item, value !== null && styles.answered, current && styles.current)}
    >
      <span className={styles.number}>{item.id}</span>
      <div className={styles.page}>
        <h3 id={titleId}>{item.title}</h3>
        <p>{item.excerpt.slice(0, EXCERPT_LENGTH)}</p>
        <LabelChoice labelledBy={titleId} value={value} onPick={onAnswer} onFocus={onFocus} onKeyDown={onKeyDown} />
      </div>
    </li>
  );
}

export interface AnnotatorProps {
  items: AuditItem[];
  annotator: string;
}

/** The pages to label, with single-key answers, and how the judge compares once some are labelled. */
export default function Annotator({ items, annotator }: AnnotatorProps) {
  const { answerOf, done, answer, said, problem, saves } = useAuditAnswers(items, annotator);
  const [currentId, setCurrentId] = useState(items[0]?.id);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const isOpen = ({ id }: AuditItem) => answerOf(id) === null;
  // The current item stays while it is answered, so the keyboard never loses its place.
  const visible = onlyOpen ? items.filter((item) => isOpen(item) || item.id === currentId) : items;

  useEffect(() => {
    if (currentId !== undefined) elements.current.get(currentId)?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  // Focus goes to the item's checked label, or its first.
  const goTo = (item: AuditItem | undefined) => {
    if (!item) return;
    setCurrentId(item.id);
    elements.current.get(item.id)?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus();
  };

  // Single-key answers work only while focus is inside the list (WCAG 2.1.4), never in a text box.
  // Arrow keys belong to the radios (they change the answer); Tab moves between items.
  const onKeyDown = (event: KeyboardEvent, item: AuditItem) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const label = GRADES.find((grade) => String(grade) === event.key);
    if (label === undefined && event.key !== "Backspace") return;
    event.preventDefault();
    void answer(item.id, label ?? null);
    if (label !== undefined) goTo(visible[visible.indexOf(item) + 1]);
  };

  return (
    <div>
      <Rubric />
      <div className={styles.actions}>
        <span>{copy.answered(done, items.length)}</span>
        <Chip
          pressed={onlyOpen}
          onClick={() => {
            setOnlyOpen(!onlyOpen);
            if (currentId !== undefined && answerOf(currentId) !== null) setCurrentId(undefined);
          }}
        >
          {copy.unansweredOnly}
        </Chip>
        <Button
          variant="quiet"
          onClick={() => {
            goTo(items.find(isOpen));
          }}
        >
          {copy.nextUnanswered}
        </Button>
        {problem !== null && <Status ok={false}>{problem}</Status>}
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
      <p id={KEYS_ID} className="sr-only">
        {copy.keys}
      </p>
      <ol aria-label={copy.items} aria-describedby={KEYS_ID} className={styles.items}>
        {visible.map((item) => (
          <Item
            key={item.id}
            ref={(element) => {
              if (element) elements.current.set(item.id, element);
              else elements.current.delete(item.id);
            }}
            item={item}
            current={item.id === currentId}
            value={answerOf(item.id)}
            onAnswer={(value) => {
              void answer(item.id, value);
            }}
            onFocus={() => {
              setCurrentId(item.id);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, item);
            }}
          />
        ))}
      </ol>
      <SectionTitle>{copy.judgeAgainstYou}</SectionTitle>
      <AuditScore annotator={annotator} saves={saves} />
    </div>
  );
}
