import { useState, useCallback } from "react";
import { checkCrawlStart, startCrawl, stopCrawl } from "./api";
import useRunPageData from "./useRunPageData";
import { getTheme } from "../../theme";
import { formatCount, formatDuration } from "../../shared/lib";
import { crawlStatusWords } from "../crawl-session";
import { Page, SectionTitle, Row } from "../common";
import { Button } from "../../shared/ui";
import { AnswerSource } from "./AnswerSource";
import BlueprintPreview from "./BlueprintPreview";
import { llmOf } from "./llmOf";
import { LlmCallsNote } from "./LlmCallsNote";
import { RepeatedRunNote } from "./RepeatedRunNote";
import RunOverrides from "./RunOverrides";
import { StartWarnings } from "./StartWarnings";
import { useCrawlCost } from "../config";
import { fetchRunInputs, rerunCrawl, runName } from "../runs";
import { fetchRunMode, modeNote } from "../run-mode";
import { UnreachableError, useApiResource } from "../../shared/api";

const theme = getTheme();

function SessionSummary({ state, metrics }) {
  if (!state || state.nodes.size === 0) return null;
  const statusWords = crawlStatusWords(state);
  return (
    <section aria-labelledby="run-session-title">
      <SectionTitle id="run-session-title">
        {state.status === "RUNNING" ? "This session, live" : "This session"}
      </SectionTitle>
      <Row label="Pages discovered">{formatCount(state.nodes.size)}</Row>
      <Row label="Elapsed">{formatDuration((metrics?.elapsed_seconds || 0) * 1000)}</Row>
      <Row label="Errors">{formatCount(state.errors.length)}</Row>
      <Row label="Status">{statusWords.word}</Row>
      {statusWords.reason && <Row label="Ended because">{statusWords.reason}</Row>}
      {state.stop_detail && <Row label="Detail">{state.stop_detail}</Row>}
    </section>
  );
}

const NO_CHANGES = Object.freeze({});

const failureOf = (error) => ({
  ok: false,
  text:
    error instanceof UnreachableError
      ? `${error.message} Check that it is running (make dev-backend), then try again.`
      : error.message,
});

/** `state` is the crawl session being watched, or null while the graph plays the sample.
 *  `repeat` is a recorded run to start again with changes, in place of a blueprint file. */
export default function RunPage({ onNavigate, state, metrics, onStarted, onUserStopped, repeat, onRepeatDropped }) {
  const {
    blueprints,
    templatesError,
    selected,
    setSelected,
    blueprint: chosen,
    status,
    refetchStatus,
  } = useRunPageData();
  const inputs = useApiResource(repeat ? `inputs:${repeat.run_id}` : null, (signal) =>
    fetchRunInputs(repeat.run_id, signal),
  );
  const blueprint = repeat ? (inputs.data?.blueprint ?? null) : chosen;
  const crawlName = repeat ? runName(repeat) : selected;
  const backendMode = useApiResource("run-mode", fetchRunMode).data;
  // The answers chosen for one run are not kept for the next one that is opened here.
  const [chosenAnswers, setChosenAnswers] = useState({ runId: null, value: "ask_model" });
  const canReuse = repeat && backendMode === "live" && inputs.data?.recorded_answers > 0;
  const llmAnswers = canReuse && chosenAnswers.runId === repeat.run_id ? chosenAnswers.value : "ask_model";
  const mode = llmAnswers === "ask_model" ? backendMode : "cached";
  const [msg, setMsg] = useState(null); // { ok, text }
  const [loading, setLoading] = useState(false);
  const llmCalls = status?.llm_calls ?? null;

  // The budget counts prompts, and a prompt answered from a recording is no call.
  const usesRecordedAnswers = (state?.subsystems.llm?.facts.cache_hits ?? 0) > 0;

  // The settings panel reports the changes after it has drawn. Until it has done so for this very
  // run, a start would leave out the settings the run was recorded with, or send another run's.
  const settingsOf = repeat?.run_id ?? "";
  const [reported, setReported] = useState({ settingsOf: null, patch: NO_CHANGES });
  const onPatch = useCallback((patch) => setReported({ settingsOf, patch }), [settingsOf]);
  const settingsKnown = reported.settingsOf === settingsOf;
  const overrides = settingsKnown ? reported.patch : NO_CHANGES;

  const estimate = useCrawlCost(blueprint?.stop_conditions?.max_nodes, overrides);

  const handleRun = async () => {
    if (blocked) return;
    setLoading(true);
    setMsg(null);
    try {
      if (repeat) await rerunCrawl(repeat.run_id, overrides, llmAnswers);
      else await startCrawl(selected, overrides);
      onStarted?.();
      refetchStatus();
      setMsg({ ok: true, text: `Started "${crawlName}".` });
      if (onNavigate) setTimeout(() => onNavigate("graph"), 900);
    } catch (e) {
      setMsg(failureOf(e));
    } finally {
      setLoading(false);
    }
  };

  const handleStop = async () => {
    setLoading(true);
    try {
      const res = await stopCrawl();
      refetchStatus();
      if (res.stopped) onUserStopped?.();
      setMsg({ ok: true, text: res.stopped ? "Crawl stopped." : "No active crawl." });
    } catch (e) {
      setMsg(failureOf(e));
    } finally {
      setLoading(false);
    }
  };

  // The backend's own answer wins; the live stream covers the gap between polls.
  const isRunning = Boolean(status?.running) || state?.status === "RUNNING";
  const crawlToCheck = repeat ? { run_id: repeat.run_id, llm_answers: llmAnswers } : { blueprint_file: selected };
  const canCheck = !isRunning && settingsKnown && (repeat || selected);
  const check = useApiResource(canCheck ? JSON.stringify({ ...crawlToCheck, overrides }) : null, (signal) =>
    checkCrawlStart({ ...crawlToCheck, overrides }, signal),
  );
  // A blueprint or settings that cannot be used refuse the check itself, for the reason they would refuse the start.
  const refusal = check.error && !(check.error instanceof UnreachableError) ? check.error.message : null;
  const startCheck = refusal ? { limits: [], llm_call_limit: null, problems: [refusal] } : check.data;
  const loadError = repeat ? inputs.error : templatesError;
  const shownMsg = msg ?? (loadError ? failureOf(loadError) : null);
  const failure = shownMsg || loading || isRunning ? null : status?.last_error?.message;
  const blocked = loading || isRunning || !settingsKnown || (repeat ? !inputs.data : !selected);

  return (
    <Page
      title="Run a crawl"
      lead={
        isRunning
          ? "A crawl is running. Watch it on the graph, or stop it here."
          : "Pick a blueprint, then start. The graph fills in as pages are scored and fetched."
      }
    >
      {isRunning && llmCalls && !usesRecordedAnswers && <LlmCallsNote calls={llmCalls} />}
      {repeat ? (
        <RepeatedRunNote run={repeat} seed={inputs.data?.seed ?? null} onDrop={onRepeatDropped} />
      ) : (
        <label
          htmlFor="blueprint"
          style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6, color: theme.colors.text.primary }}
        >
          Blueprint
        </label>
      )}
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        {!repeat && (
          <select
            id="blueprint"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            style={{
              minHeight: 38,
              minWidth: "min(260px, 100%)",
              maxWidth: "min(480px, 100%)",
              padding: "0 10px",
              fontSize: 14,
              background: theme.colors.background.panel,
              border: `1px solid ${theme.colors.text.muted}`,
              borderRadius: theme.radii.md,
              color: theme.colors.text.primary,
            }}
          >
            {blueprints.length === 0 && <option value="">No blueprints found</option>}
            {blueprints.map(({ file, name, topic }) => (
              <option key={file} value={file}>
                {topic ? `${name}: ${topic}` : name}
              </option>
            ))}
          </select>
        )}
        <Button variant="primary" onClick={handleRun} disabled={blocked}>
          {loading && !isRunning ? "Starting…" : "Start crawl"}
        </Button>
        <Button onClick={handleStop} disabled={loading || !isRunning}>
          Stop crawl
        </Button>
      </div>

      {shownMsg && (
        <p
          role={shownMsg.ok ? "status" : "alert"}
          style={{
            fontSize: 14,
            marginTop: 12,
            fontWeight: 500,
            color: shownMsg.ok ? theme.colors.text.primary : theme.colors.accent.red,
          }}
        >
          {shownMsg.text}
        </p>
      )}

      {failure && (
        <p role="alert" style={{ fontSize: 14, marginTop: 12, fontWeight: 500, color: theme.colors.accent.red }}>
          {failure}
        </p>
      )}

      {startCheck && !isRunning && (
        <StartWarnings
          check={startCheck}
          expectedCalls={mode === "live" && estimate && !refusal ? estimate.uncapped : null}
        />
      )}

      {mode && blueprint && (
        <p style={{ fontSize: 14, color: theme.colors.text.secondary, margin: "12px 0 0", maxWidth: "65ch" }}>
          {modeNote(mode, llmOf(blueprint))}
        </p>
      )}

      {canReuse && (
        <AnswerSource
          recorded={inputs.data.recorded_answers}
          value={llmAnswers}
          disabled={isRunning}
          onChange={(value) => setChosenAnswers({ runId: repeat.run_id, value })}
        />
      )}

      {(!repeat || inputs.data) && (
        <RunOverrides
          key={settingsOf}
          onPatch={onPatch}
          disabled={isRunning}
          initial={inputs.data?.overrides ?? null}
          blueprintStrategy={blueprint?.stop_conditions?.priority_strategy ?? null}
        />
      )}

      <BlueprintPreview blueprint={blueprint} mode={mode} estimate={mode === "cached" ? undefined : estimate} />
      <SessionSummary state={state} metrics={metrics} />
    </Page>
  );
}
