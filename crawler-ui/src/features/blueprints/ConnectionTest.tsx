import { useState } from "react";

import { useApiMutation } from "../../shared/api";
import { formatDuration } from "../../shared/lib/format";
import { Button } from "../../shared/ui";
import type { ConnectionReport } from "./api";
import { checkModelConnection } from "./api";
import styles from "./ConnectionTest.module.css";

interface ConnectionTestProps {
  provider: string;
  model: string;
  /** What the model is used for, so two buttons on one page have different names. */
  purpose: string;
  /** The model was asked: what is known about its provider may have changed. */
  onTested: () => void;
}

const wordsFor = (report: ConnectionReport) =>
  report.ok ? `${report.message} It took ${formatDuration(report.latency_ms)}.` : report.message;

/**
 * Asks the chosen model one short question and says whether it answered, or what to do.
 * Give it a `key` of the provider and model, so an answer never stays beside another choice.
 */
export default function ConnectionTest({ provider, model, purpose, onTested }: ConnectionTestProps) {
  const { mutate, error, pending } = useApiMutation(checkModelConnection);
  const [report, setReport] = useState<ConnectionReport | null>(null);

  const test = () => {
    setReport(null);
    mutate(provider, model).then(
      (answer) => {
        setReport(answer);
        onTested();
      },
      () => {
        // useApiMutation keeps the error, which is shown below.
      },
    );
  };

  let result = "";
  if (pending) result = "Asking the model. A local one can take a while the first time.";
  else if (error) result = error.message;
  else if (report) result = wordsFor(report);

  return (
    <div className={styles.test}>
      <Button disabled={pending || !provider || !model} onClick={test}>
        Test the {purpose} model
      </Button>
      <p role="status" className={styles.result}>
        {result}
      </p>
    </div>
  );
}
