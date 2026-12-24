import { useState, useCallback } from "react";
import { startCrawl, stopCrawl } from "./api";
import useRunPageData from "./useRunPageData";
import { getTheme } from "../../theme";
import { formatCount, formatDuration } from "../../shared/lib";
import { crawlStatusWords } from "../crawl-session";
import { Page, SectionTitle, Row, buttonPrimary, buttonOutline } from "../common";
import { RepeatedRunNote } from "./RepeatedRunNote";
import RunOverrides from "./RunOverrides";
import { useCrawlCost } from "../config";
import { fetchRunInputs, rerunCrawl, runName } from "../runs";
import { fetchRunMode, modeNote, providerRow } from "../run-mode";
import { useApiResource } from "../../shared/api";
import { Explain } from "../../shared/ui";

const theme = getTheme();

function CostRow({ pages }) {
  const estimate = useCrawlCost(pages);
  if (!estimate) return <Row label="LLM calls (estimate)">{Number.isFinite(Number(pages)) ? "…" : "—"}</Row>;
  return (
    <Row
      label="LLM calls (estimate)"
      note={estimate.capped ? "Capped by the per-crawl call limit." : "From the example page, at the saved settings."}
    >
      up to {formatCount(estimate.calls)}
    </Row>
  );
}

const llmOf = (blueprint) => ({
  provider: blueprint?.scoring?.params?.scoring_type ?? null,
  model: blueprint?.scoring?.params?.model_information ?? null,
});

function BlueprintPreview({ blueprint, mode }) {
  if (!blueprint) return null;
  const scoring = blueprint.scoring || {};
  const stop = blueprint.stop_conditions || {};
  // domains and extraction.fields are keyed objects in blueprints, not arrays
  const count = (x) => (Array.isArray(x) ? x.length : Object.keys(x || {}).length);
  const seeds = count(blueprint.domains);
  const fields = count(blueprint.extraction?.fields);
  return (
    <section aria-labelledby="run-preview-title">
      <SectionTitle id="run-preview-title">What this will run</SectionTitle>
      <p
        style={{
          fontFamily: theme.typography.fontDisplay,
          fontSize: 18,
          lineHeight: 1.4,
          color: theme.colors.text.primary,
          marginBottom: 6,
          maxWidth: "52ch",
        }}
      >
        {blueprint.target_topic || "No target topic set."}
      </p>
      {scoring.params?.scoring_type && <Row label="LLM">{providerRow(mode, llmOf(blueprint))}</Row>}
      {scoring.strategy && <Row label="Scoring strategy">{scoring.strategy}</Row>}
      {stop.priority_strategy && <Row label={<Explain text="Priority strategy" />}>{stop.priority_strategy}</Row>}
      {stop.max_nodes && <Row label="Stops after">{formatCount(stop.max_nodes)} pages</Row>}
      {stop.max_nodes && <CostRow pages={stop.max_nodes} />}
      {stop.max_depth != null && <Row label="Maximum depth">{formatCount(stop.max_depth)} links from a seed</Row>}
      <Row label="Seed domains">{seeds}</Row>
      <Row label="Extraction fields">{fields}</Row>
    </section>
  );
}

function SessionSummary({ state, metrics }) {
  if (!state || state.nodes.size === 0) return null;
  const statusWords = crawlStatusWords(state);
  return (
    <section aria-labelledby="run-session-title">
      <SectionTitle id="run-session-title">
        {state.status === "RUNNING" ? "This session, live" : "This session"}
      </SectionTitle>
      <Row label="Pages discovered">{state.nodes.size}</Row>
      <Row label="Elapsed">{formatDuration((metrics?.elapsed_seconds || 0) * 1000)}</Row>
      <Row label="Errors">{state.errors.length}</Row>
      <Row label="Status">{statusWords.word}</Row>
      {statusWords.reason && <Row label="Ended because">{statusWords.reason}</Row>}
      {state.stop_detail && <Row label="Detail">{state.stop_detail}</Row>}
    </section>
  );
}

/** `state` is the crawl session being watched, or null while the graph plays the sample.
 *  `repeat` is a recorded run to start again with changes, in place of a blueprint file. */
export default function RunPage({ onNavigate, state, metrics, onStarted, onUserStopped, repeat, onRepeatDropped }) {
  const {
    templates,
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
  const mode = useApiResource("run-mode", fetchRunMode).data;
  const [msg, setMsg] = useState(null); // { ok, text }
  const [loading, setLoading] = useState(false);
  const llmCalls = status?.llm_calls ?? null;

  const [overrides, setOverrides] = useState({});
  const onPatch = useCallback((p) => setOverrides(p), []);

  const handleRun = async () => {
    if (blocked) return;
    setLoading(true);
    setMsg(null);
    try {
      if (repeat) await rerunCrawl(repeat.run_id, overrides);
      else await startCrawl(selected, overrides);
      onStarted?.();
      refetchStatus();
      setMsg({ ok: true, text: `Started "${crawlName}".` });
      if (onNavigate) setTimeout(() => onNavigate("graph"), 900);
    } catch (e) {
      setMsg({ ok: false, text: e.message });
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
      setMsg({ ok: false, text: e.message });
    } finally {
      setLoading(false);
    }
  };

  // The backend's own answer wins; the live stream covers the gap between polls.
  const isRunning = Boolean(status?.running) || state?.status === "RUNNING";
  const loadError = repeat ? inputs.error : templatesError;
  const shownMsg = msg ?? (loadError ? { ok: false, text: loadError.message } : null);
  const failure = shownMsg || loading || isRunning ? null : status?.last_error?.message;
  const blocked = loading || isRunning || (repeat ? !inputs.data : !selected);

  return (
    <Page
      title="Run a crawl"
      lead={
        isRunning
          ? "A crawl is running. Watch it on the graph, or stop it here."
          : "Pick a blueprint, then start. The graph fills in as pages are scored and fetched."
      }
    >
      {isRunning && llmCalls && (
        <p style={{ fontSize: 14, color: theme.colors.text.secondary, margin: "0 0 12px" }}>
          {llmCalls.limit === null
            ? `LLM calls so far: ${llmCalls.used}. No cap is set.`
            : `LLM calls: ${llmCalls.used} of ${llmCalls.limit}.`}
          {llmCalls.refused > 0 &&
            ` ${llmCalls.refused} calls were refused once the cap was reached; those links were scored on NLP alone.`}
        </p>
      )}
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
              padding: "0 10px",
              fontSize: 14,
              background: theme.colors.background.panel,
              border: `1px solid ${theme.colors.text.muted}`,
              borderRadius: theme.radii.md,
              color: theme.colors.text.primary,
            }}
          >
            {templates.length === 0 && <option value="">No blueprints found</option>}
            {templates.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <button type="button" onClick={handleRun} disabled={blocked} style={buttonPrimary(blocked)}>
          {loading && !isRunning ? "Starting…" : "Start crawl"}
        </button>
        <button
          type="button"
          onClick={handleStop}
          disabled={loading || !isRunning}
          style={buttonOutline(loading || !isRunning)}
        >
          Stop crawl
        </button>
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
          {shownMsg.ok
            ? shownMsg.text
            : `${shownMsg.text.replace(/[.!?]?\s*$/, ".")} Check that the backend is running (make dev-backend), then try again.`}
        </p>
      )}

      {failure && (
        <p role="alert" style={{ fontSize: 14, marginTop: 12, fontWeight: 500, color: theme.colors.accent.red }}>
          {failure}
        </p>
      )}

      {mode && blueprint && (
        <p style={{ fontSize: 14, color: theme.colors.text.secondary, margin: "12px 0 0", maxWidth: "65ch" }}>
          {modeNote(mode, llmOf(blueprint))}
        </p>
      )}

      {(!repeat || inputs.data) && (
        <RunOverrides
          key={repeat?.run_id ?? ""}
          onPatch={onPatch}
          disabled={isRunning}
          initial={inputs.data?.overrides ?? null}
        />
      )}

      <BlueprintPreview blueprint={blueprint} mode={mode} />
      <SessionSummary state={state} metrics={metrics} />
    </Page>
  );
}
