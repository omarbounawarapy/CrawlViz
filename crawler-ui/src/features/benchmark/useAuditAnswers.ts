import { useState } from "react";
import { failureText } from "../../shared/api";
import { putAuditLabel } from "./api";
import { auditMessages as copy } from "./messages";
import type { AuditItem } from "./replies";

/** An item's label, or null while it has none. */
export type Answer = number | null;

export interface AuditAnswers {
  answerOf: (id: string) => Answer;
  done: number;
  /** Shows the answer at once and saves it; the earlier one comes back when it cannot be saved. */
  answer: (id: string, value: Answer) => Promise<void>;
  /** What the last answer did, for screen readers. */
  said: string;
  /** Why the last answer was not saved, or null. */
  problem: string | null;
  /** How many answers were saved, so the score knows when to load again. */
  saves: number;
}

/** One annotator's answers, saved one by one as they are given. */
export default function useAuditAnswers(items: AuditItem[], annotator: string): AuditAnswers {
  const [answers, setAnswers] = useState<ReadonlyMap<string, Answer>>(
    () => new Map(items.map(({ id, human_label }) => [id, human_label])),
  );
  const [said, setSaid] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saves, setSaves] = useState(0);

  const answerOf = (id: string) => answers.get(id) ?? null;
  const show = (id: string, value: Answer) => {
    setAnswers((current) => new Map(current).set(id, value));
  };

  const answer = async (id: string, value: Answer) => {
    const previous = answerOf(id);
    setProblem(null);
    show(id, value);
    setSaid(value === null ? copy.cleared(id) : copy.labelled(id, value));
    try {
      await putAuditLabel(id, value, annotator);
      setSaves((count) => count + 1);
    } catch (reason) {
      setProblem(copy.notSaved(id, failureText(reason)));
      show(id, previous);
    }
  };

  const done = [...answers.values()].filter((value) => value !== null).length;
  return { answerOf, done, answer, said, problem, saves };
}
