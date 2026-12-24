import { useState } from "react";
import { fetchBenchmarkEstimate } from "./api";
import { useApiResource } from "../../shared/api";
import { getTheme } from "../../theme";
import { SectionTitle, Button, Field, Grid, Select, Status, TextInput, useFocusableWhenScrolling } from "../common";
import { NumberField } from "../../shared/ui";
import { formatCount, formatPercent } from "../../shared/lib";
import { armName } from "./arms";
import useBenchmarkJob from "./useBenchmarkJob";

const { text, background } = getTheme().colors;

// Every invocation also re-runs the four baselines (they are deterministic per seed).
const ARMS = [
  ["cascade", `${armName("cascade")} (live LLM)`, { cascade: true }, "cascade"],
  ["replay", `${armName("cascade")}, replayed from the cache (no LLM)`, { cascade: true, replay_only: true }, null],
  ["llm_all", `${armName("llm_all")} (live LLM)`, { cascade: true, llm_all: true }, "llm_all"],
  ["no_llm", `${armName("no_llm")} (replays its expansion)`, { cascade: true, no_llm: true }, null],
  ["baselines", `Baselines only: ${["bfs", "random", "anchor_lexical", "oracle"].map(armName).join(", ")}`, {}, null],
];

const DAILY_CAP = 200_000; // Groq's daily token cap

export default function JobPanel() {
  const [form, setForm] = useState({
    arm: "cascade",
    graph: "benchmark/data/isi.json",
    budget: 50,
    reps: 1,
    llm_cache: "benchmark/data/exp_cache.jsonl",
    runs_file: "benchmark/data/exp_runs.json",
  });
  const { job, running, pending, error, start, stop } = useBenchmarkJob();
  const { data: est } = useApiResource(`${form.budget}:${job.state}`, (signal) =>
    fetchBenchmarkEstimate(Number(form.budget), signal),
  );
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const armDef = ARMS.find((a) => a[0] === form.arm);
  const recorded = armDef[3] ? est?.arms?.[armDef[3]] : null;
  const estimate = recorded ? recorded.tokens_for_budget * Number(form.reps) : null;

  const startRun = () =>
    start("run", {
      graph: form.graph,
      budget: Number(form.budget),
      reps: Number(form.reps),
      llm_cache: form.llm_cache,
      runs_file: form.runs_file,
      ...armDef[2],
    });

  return (
    <>
      <SectionTitle>Run an arm</SectionTitle>
      <Grid>
        <Field label="Arm">
          <Select value={form.arm} onChange={set("arm")} disabled={running}>
            {ARMS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Graph file">
          <TextInput value={form.graph} onChange={set("graph")} disabled={running} />
        </Field>
        <Field label="Budget (fetched pages)">
          <Select value={form.budget} onChange={set("budget")} disabled={running}>
            {[10, 50, 100, 200].map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Select>
        </Field>
        <Field label="Repeats">
          <NumberField
            integer
            nullable
            value={form.reps}
            disabled={running}
            onChange={(reps) => setForm((f) => ({ ...f, reps }))}
          />
        </Field>
        <Field
          label="LLM cache"
          hint="A replay and the cascade without the LLM read it; keep it the same for runs you compare."
        >
          <TextInput value={form.llm_cache} onChange={set("llm_cache")} disabled={running} />
        </Field>
        <Field label="Recorded runs file">
          <TextInput value={form.runs_file} onChange={set("runs_file")} disabled={running} />
        </Field>
      </Grid>
      {armDef[3] && (
        <p
          style={{
            fontSize: 13,
            color: estimate > DAILY_CAP * 0.5 ? getTheme().colors.accent.red : text.muted,
            margin: "0 0 12px",
          }}
        >
          {estimate == null ? (
            `No recorded run of "${armName(armDef[3])}" to estimate tokens from (Groq's daily cap is 200k).`
          ) : (
            <>
              About {formatCount(estimate)} tokens, from {recorded.runs} recorded run(s) of "{armName(armDef[3])}" at{" "}
              {formatCount(recorded.tokens_per_page)} per page: {formatPercent(estimate / DAILY_CAP)} of Groq's 200k
              daily cap.
              {estimate > DAILY_CAP * 0.5 && " Run in smaller pieces."}
            </>
          )}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Button variant="primary" disabled={running || pending} onClick={startRun}>
          Start run
        </Button>
        <Button disabled={running || pending} onClick={() => start("analyze", {})}>
          Run analysis
        </Button>
        <Button variant="danger" armed disabled={!running || pending} onClick={stop}>
          Stop
        </Button>
        {error && <Status ok={false}>{error.message}</Status>}
        {job.state !== "idle" && (
          <Status ok={!["failed", "interrupted"].includes(job.state)}>
            {job.state} · {job.elapsed}s
          </Status>
        )}
      </div>
      {job.state !== "idle" && (
        <>
          <p style={{ fontSize: 12, color: text.muted, margin: "10px 0 4px" }}>
            {job.command} · {job.new_results?.length ?? 0}
            {job.expected_results ? ` of ${job.expected_results}` : ""} result files written · {job.rate_limit_mentions}{" "}
            rate-limit lines
          </p>
          <JobLog lines={job.log} />
        </>
      )}
    </>
  );
}

// The job output scrolls past a fixed height; it takes keyboard focus once it does, so arrow keys scroll it.
function JobLog({ lines }) {
  const ref = useFocusableWhenScrolling();
  return (
    <pre
      ref={ref}
      role="log"
      aria-label="Job output"
      className="focus-box"
      style={{
        fontFamily: getTheme().typography.fontData,
        fontSize: 12,
        maxHeight: 220,
        overflow: "auto",
        background: background.panel,
        border: `1px solid ${background.border}`,
        padding: 10,
        margin: 0,
        whiteSpace: "pre-wrap",
      }}
    >
      {lines.join("\n")}
    </pre>
  );
}
