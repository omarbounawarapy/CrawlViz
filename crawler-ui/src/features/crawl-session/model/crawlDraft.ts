import type { CandidateRecord, ErrorRecord, NodeDetailRecord } from "../../../../../docs/crawl_messages";
import type { CrawlPage, CrawlState, StageStat } from "./crawlState";

/** The parts of the state that grow with the crawl, as copies this draft may change. */
interface OwnParts {
  nodes?: Map<string, CrawlPage>;
  edges?: Set<string>;
  candidates?: CandidateRecord[];
  nodeDetails?: Partial<Record<string, NodeDetailRecord>>;
  errors?: ErrorRecord[];
  pipelineStats?: Partial<Record<string, StageStat>>;
}

/**
 * The next state while events are applied to it. A growing part is copied the first time an event
 * changes it, so many events cost one copy, and a part no event touched stays the same object: what
 * is computed from it need not be computed again.
 */
export class CrawlDraft {
  #state: CrawlState;
  #own: OwnParts = {};

  constructor(state: CrawlState) {
    this.#state = state;
  }

  get state(): Readonly<CrawlState> {
    return this.#state;
  }

  set(fields: Partial<Omit<CrawlState, keyof OwnParts>>): void {
    this.#state = { ...this.#state, ...fields };
  }

  /** Replaces parts whole, as a snapshot of the crawl does. */
  replace(fields: Partial<CrawlState>): void {
    this.#own = {};
    this.#state = { ...this.#state, ...fields };
  }

  nodes(): Map<string, CrawlPage> {
    return (this.#own.nodes ??= this.#adopt("nodes", new Map(this.#state.nodes)));
  }

  edges(): Set<string> {
    return (this.#own.edges ??= this.#adopt("edges", new Set(this.#state.edges)));
  }

  candidates(): CandidateRecord[] {
    return (this.#own.candidates ??= this.#adopt("candidates", [...this.#state.candidates]));
  }

  nodeDetails(): Partial<Record<string, NodeDetailRecord>> {
    return (this.#own.nodeDetails ??= this.#adopt("nodeDetails", { ...this.#state.nodeDetails }));
  }

  errors(): ErrorRecord[] {
    return (this.#own.errors ??= this.#adopt("errors", [...this.#state.errors]));
  }

  pipelineStats(): Partial<Record<string, StageStat>> {
    return (this.#own.pipelineStats ??= this.#adopt("pipelineStats", { ...this.#state.pipelineStats }));
  }

  /** The state as it is now. Later events change copies, never what this returned. */
  finish(): CrawlState {
    this.#own = {};
    return this.#state;
  }

  #adopt<Part extends CrawlState[keyof OwnParts]>(name: keyof OwnParts, part: Part): Part {
    this.#state = { ...this.#state, [name]: part };
    return part;
  }
}
