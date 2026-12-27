import { useState } from "react";
import { failureText, useApiResource } from "../../shared/api";
import { Button, Field, Grid, NumberField, Select, Status, TextInput } from "../../shared/ui";
import { SectionTitle } from "../common";
import { fetchBenchmarkEstimate } from "./api";
import JobProgress, { JobState } from "./JobProgress";
import styles from "./JobPanel.module.css";
import { JOB_ARMS, jobArm } from "./jobArms";
import { jobMessages as copy } from "./messages";
import TokenEstimateNote from "./TokenEstimateNote";
import useBenchmarkJob from "./useBenchmarkJob";

const BUDGETS = [10, 50, 100, 200];

interface JobForm {
  arm: string;
  graph: string;
  budget: number;
  /** Null while the box is empty. */
  reps: number | null;
  llm_cache: string;
  runs_file: string;
}

const INITIAL_FORM: JobForm = {
  arm: "cascade",
  graph: "benchmark/data/isi.json",
  budget: 50,
  reps: 1,
  llm_cache: "benchmark/data/exp_cache.jsonl",
  runs_file: "benchmark/data/exp_runs.json",
};

const canRepeat = (reps: number | null): reps is number => reps !== null && reps >= 1;

interface JobFieldsProps {
  form: JobForm;
  disabled: boolean;
  onChange: (change: Partial<JobForm>) => void;
}

function JobFields({ form, disabled, onChange }: JobFieldsProps) {
  const pathInput = (key: "graph" | "llm_cache" | "runs_file") => (
    <TextInput
      value={form[key]}
      disabled={disabled}
      onChange={(event) => {
        onChange({ [key]: event.target.value });
      }}
    />
  );
  return (
    <Grid>
      <Field label={copy.arm}>
        <Select
          value={form.arm}
          disabled={disabled}
          onChange={(event) => {
            onChange({ arm: event.target.value });
          }}
        >
          {JOB_ARMS.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={copy.graphFile}>{pathInput("graph")}</Field>
      <Field label={copy.budget}>
        <Select
          value={form.budget}
          disabled={disabled}
          onChange={(event) => {
            onChange({ budget: Number(event.target.value) });
          }}
        >
          {BUDGETS.map((budget) => (
            <option key={budget}>{budget}</option>
          ))}
        </Select>
      </Field>
      <Field label={copy.repeats} error={canRepeat(form.reps) ? undefined : copy.repeatsNeeded}>
        <NumberField
          integer
          nullable
          value={form.reps}
          disabled={disabled}
          onChange={(reps) => {
            onChange({ reps });
          }}
        />
      </Field>
      <Field label={copy.llmCache} hint={copy.llmCacheHint}>
        {pathInput("llm_cache")}
      </Field>
      <Field label={copy.runsFile}>{pathInput("runs_file")}</Field>
    </Grid>
  );
}

/** Starts, watches and stops the one benchmark job the backend runs at a time. */
export default function JobPanel() {
  const [form, setForm] = useState(INITIAL_FORM);
  const { job, running, pending, error, start, stop } = useBenchmarkJob();
  const { data: estimate } = useApiResource(`${String(form.budget)}:${job.state}`, (signal) =>
    fetchBenchmarkEstimate(form.budget, signal),
  );
  const { arm: armId, reps, ...settings } = form;
  const { flags, costsLike } = jobArm(armId);
  const busy = running || pending;

  return (
    <>
      <SectionTitle>{copy.title}</SectionTitle>
      <JobFields
        form={form}
        disabled={running}
        onChange={(change) => {
          setForm((current) => ({ ...current, ...change }));
        }}
      />
      {costsLike !== null && canRepeat(reps) && (
        <TokenEstimateNote arm={costsLike} recorded={estimate?.arms[costsLike]} repeats={reps} />
      )}
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={busy || !canRepeat(reps)}
          onClick={() => {
            void start("run", { ...settings, reps, ...flags });
          }}
        >
          {copy.start}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            void start("analyze", {});
          }}
        >
          {copy.analyze}
        </Button>
        <Button
          variant="danger"
          disabled={!running || pending}
          onClick={() => {
            void stop();
          }}
        >
          {copy.stop}
        </Button>
        {error && <Status ok={false}>{failureText(error)}</Status>}
        <JobState job={job} />
      </div>
      <JobProgress job={job} />
    </>
  );
}
