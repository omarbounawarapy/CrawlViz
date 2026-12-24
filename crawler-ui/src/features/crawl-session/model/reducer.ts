/** The one store of the crawl on screen: live events, recorded runs and replay all go through it. */
import { applyTo } from "./applyEvent";
import { CrawlDraft } from "./crawlDraft";
import type { CrawlAction, CrawlEvent, LoggedEvent } from "./crawlEvents";
import { INITIAL_STATE, type Checkpoint, type CrawlState } from "./crawlState";

/** A checkpoint is kept after every so many events, so a seek replays at most a few hundred. */
export const SNAPSHOT_INTERVAL = 200;
/** Each checkpoint holds a copy of the page map; past this many, every other one is dropped. */
export const MAX_CHECKPOINTS = 120;

function withCheckpoint(checkpoints: readonly Checkpoint[], added: Checkpoint): readonly Checkpoint[] {
  const all = [...checkpoints, added];
  if (all.length <= MAX_CHECKPOINTS) return all;
  return all.filter((_, i) => i % 2 === 1 || i === all.length - 1);
}

function append(state: CrawlState, events: readonly CrawlEvent[]): CrawlState {
  const draft = new CrawlDraft(state);
  const logged: LoggedEvent[] = [];
  let checkpoints = state._checkpoints;
  for (const event of events) {
    applyTo(draft, event);
    logged.push({ ...event, _receivedAt: event._receivedAt ?? Date.now() });
    const count = state.eventLog.length + logged.length;
    if (count % SNAPSHOT_INTERVAL === 0) {
      // Without the log: each checkpoint would otherwise keep an old copy of it alive.
      const past = { ...draft.finish(), eventLog: [], _checkpoints: [] };
      checkpoints = withCheckpoint(checkpoints, { index: count - 1, state: past });
    }
  }
  return {
    ...draft.finish(),
    eventLog: state.eventLog.concat(logged),
    _checkpoints: checkpoints,
    _replayIndex: null,
  };
}

/** The crawl as it was just after the event at `index`, from the nearest checkpoint before it. */
function replayTo(state: CrawlState, index: number): CrawlState {
  const last = Math.max(-1, Math.min(index, state.eventLog.length - 1));
  const checkpoint = state._checkpoints.findLast((candidate) => candidate.index <= last);
  const draft = new CrawlDraft(checkpoint?.state ?? INITIAL_STATE);
  for (const event of state.eventLog.slice((checkpoint?.index ?? -1) + 1, last + 1)) applyTo(draft, event);
  return { ...draft.finish(), eventLog: state.eventLog, _checkpoints: state._checkpoints };
}

export function crawlReducer(state: CrawlState, action: CrawlAction): CrawlState {
  switch (action.type) {
    case "__RESET":
      return INITIAL_STATE;
    case "__BATCH":
      return append(state, action.events);
    case "__REPLAY_SEEK":
      return { ...replayTo(state, action.index), _replayIndex: action.index };
    case "__REPLAY_EXIT":
      return { ...replayTo(state, state.eventLog.length - 1), _replayIndex: null };
    default:
      return append(state, [action]);
  }
}
