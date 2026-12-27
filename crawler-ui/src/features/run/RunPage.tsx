import { Button } from "../../shared/ui";
import { Page } from "../common";
import { useCrawlCost } from "../config";
import { llmFactsOf, type CrawlFigures, type CrawlState } from "../crawl-session";
import { modeNote } from "../run-mode";
import type { RunSummary } from "../runs";
import { AnswerSource } from "./AnswerSource";
import { BlueprintPreview } from "./BlueprintPreview";
import { BlueprintSelect } from "./BlueprintSelect";
import { LlmCallsNote } from "./LlmCallsNote";
import { runMessages as copy } from "./messages";
import { RepeatedRunNote } from "./RepeatedRunNote";
import { llmOf } from "./runBlueprint";
import styles from "./RunPage.module.css";
import { RunOverrides } from "./RunOverrides";
import { SessionSummary } from "./SessionSummary";
import { StartWarnings } from "./StartWarnings";
import { useCrawlToRun } from "./useCrawlToRun";
import { useRunPageData } from "./useRunPageData";
import { useStartCheck } from "./useStartCheck";
import { failureOf, useStartStop, type Outcome } from "./useStartStop";

const SELECT_ID = "blueprint";

export interface RunPageProps {
  onNavigate: (section: "graph") => void;
  /** The crawl session being watched, or null while the graph plays the sample. */
  state: CrawlState | null;
  metrics: CrawlFigures;
  onStarted: () => void;
  onUserStopped: () => void;
  /** A recorded run to start again with changes, in place of a blueprint file. */
  repeat: RunSummary | null;
  onRepeatDropped: () => void;
}

function OutcomeLine({ ok, text }: Outcome) {
  return (
    <p role={ok ? "status" : "alert"} className={ok ? styles.outcome : styles.failure}>
      {text}
    </p>
  );
}

/** Choose what to crawl, see what that will do, and start or stop it. */
export default function RunPage(props: RunPageProps) {
  const { state, repeat } = props;
  const data = useRunPageData();
  const { status } = data;
  const crawl = useCrawlToRun(repeat, data);
  const { blueprint, mode, recorded } = crawl;
  const { outcome, pending, handleStart, handleStop } = useStartStop({
    crawlName: crawl.name,
    start: crawl.start,
    onStarted: props.onStarted,
    onStopped: props.onUserStopped,
    showGraph: () => {
      props.onNavigate("graph");
    },
    onAnswered: data.refetchStatus,
  });

  // The backend's own answer wins; the live stream covers the gap between polls.
  const isRunning = status?.running === true || state?.status === "RUNNING";
  const { check, refused } = useStartCheck(isRunning ? null : crawl.toCheck);
  // A blueprint without a page limit has no number of pages to estimate for.
  const estimate = useCrawlCost(blueprint?.stop_conditions?.max_nodes ?? undefined, crawl.overrides);

  const loadError = repeat ? crawl.loadError : data.blueprintsError;
  const shownOutcome = outcome ?? (loadError ? failureOf(loadError) : null);
  const lastFailure = shownOutcome || pending || isRunning ? null : status?.last_error?.message;
  // The budget counts prompts, and a prompt answered from a recording is no call.
  const usesRecordedAnswers = (llmFactsOf(state?.subsystems ?? {})?.cache_hits ?? 0) > 0;

  return (
    <Page title={copy.title} lead={isRunning ? copy.runningLead : copy.lead}>
      {isRunning && status?.llm_calls && !usesRecordedAnswers && <LlmCallsNote calls={status.llm_calls} />}
      {repeat ? (
        <RepeatedRunNote run={repeat} seed={recorded?.seed ?? null} onDrop={props.onRepeatDropped} />
      ) : (
        <label htmlFor={SELECT_ID} className={styles.label}>
          {copy.blueprint}
        </label>
      )}
      <div className={styles.actions}>
        {!repeat && (
          <BlueprintSelect
            id={SELECT_ID}
            blueprints={data.blueprints}
            selected={data.selected}
            onSelect={data.setSelected}
          />
        )}
        <Button variant="primary" onClick={handleStart} disabled={pending || isRunning || !crawl.ready}>
          {pending && !isRunning ? copy.starting : copy.start}
        </Button>
        <Button onClick={handleStop} disabled={pending || !isRunning}>
          {copy.stop}
        </Button>
      </div>

      {shownOutcome && <OutcomeLine {...shownOutcome} />}
      {lastFailure && <OutcomeLine ok={false} text={lastFailure} />}
      {check && !isRunning && (
        <StartWarnings
          check={check}
          expectedCalls={mode === "live" && !refused ? (estimate?.uncapped ?? null) : null}
        />
      )}
      {mode && blueprint && <p className={styles.mode}>{modeNote(mode, llmOf(blueprint))}</p>}
      {crawl.reusableAnswers > 0 && (
        <AnswerSource
          recorded={crawl.reusableAnswers}
          value={crawl.answers}
          disabled={isRunning}
          onChange={crawl.chooseAnswers}
        />
      )}
      {(!repeat || recorded) && (
        <RunOverrides
          key={crawl.settingsKey}
          onPatch={crawl.onPatch}
          disabled={isRunning}
          initial={recorded?.overrides ?? null}
          blueprintStrategy={blueprint?.stop_conditions?.priority_strategy ?? null}
        />
      )}
      {blueprint && (
        <BlueprintPreview
          blueprint={blueprint}
          mode={mode}
          estimate={mode === "cached" ? null : (estimate ?? "loading")}
        />
      )}
      {state && <SessionSummary state={state} metrics={props.metrics} />}
    </Page>
  );
}
