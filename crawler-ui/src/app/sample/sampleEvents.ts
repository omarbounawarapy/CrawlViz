import type { CrawlMessage, NodeState } from "../../../../docs/crawl_messages";
import { grownSample, SAMPLE_LINKS, SAMPLE_PAGES, type SampleLink, type SamplePage } from "./sampleTree";

/** A message of the sample crawl, without its time, and how long after the start it comes. */
export interface TimedMessage {
  afterMs: number;
  /** The message as sent at `now`, in Unix seconds. */
  at: (now: number) => CrawlMessage;
}

/** How fast the sample plays, in milliseconds. */
interface Pace {
  page: number;
  state: number;
  detail: number;
}

// The small sample takes about four seconds, slow enough to watch it grow; a large one nine.
const SMALL_PACE: Pace = { page: 200, state: 220, detail: 300 };
const LARGE_SAMPLE_MS = 9000;
const SHORTEST_STEP_MS = 12;
const SNAPSHOT_AT_MS = 150;
const PAGES_FROM_MS = 400;
const LINKS_FROM_MS = 600;
const LINK_STEP_MS = 300;

const STAGES: readonly NodeState[] = ["CREATED", "FETCHED", "FILTERED", "SCORED", "EXPANDED"];
const LLM_SCORE_MAX = 100;
/** A link the LLM never rated ranks below the rated ones. */
const UNRATED_SHARE = 0.375;

const addressOf = (slug: string) => `/wiki/${slug}`;
const priorityOf = ({ llm, nlp }: SamplePage) => (llm === null ? nlp * UNRATED_SHARE : llm / LLM_SCORE_MAX);

function paceFor(pages: number): Pace {
  const step = Math.max(SHORTEST_STEP_MS, Math.round(LARGE_SAMPLE_MS / pages));
  return { page: step, state: step * 2, detail: step * 3 };
}

const snapshot = (now: number): CrawlMessage => ({
  type: "SNAPSHOT_FULL",
  status: "RUNNING",
  stop_reason: null,
  metrics: {
    nodes_created: 0,
    nodes_fetched: 0,
    nodes_filtered: 0,
    nodes_scored: 0,
    nodes_expanded: 0,
    total_links_found: 0,
    total_items_stored: 0,
    start_time: now,
    elapsed_seconds: 0,
  },
  nodes: [],
  pipeline_stats: {} as Extract<CrawlMessage, { type: "SNAPSHOT_FULL" }>["pipeline_stats"], // no stage ran yet
  candidates: [],
  node_details: {},
  errors: [],
});

/** Figures that differ from page to page and stay the same every time the sample plays. */
const varied = (index: number, base: number, spread: number) => base + (index % spread);

const pageFound = (page: SamplePage, index: number, now: number): CrawlMessage => ({
  type: "NODE_ADDED",
  ts: now,
  node: {
    node_id: addressOf(page.slug),
    url: addressOf(page.slug),
    depth: page.parent === null ? 0 : varied(index, 1, 3),
    priority: priorityOf(page),
    // The contract has no null here, but a page the LLM did not rate must not look rated 0.
    llm_score: page.llm as number,
    parent_id: page.parent === null ? null : addressOf(page.parent),
    state: "CREATED",
    created_at: now,
  },
});

const pageMovedOn = (page: SamplePage, state: NodeState, index: number, now: number): CrawlMessage => ({
  type: "NODE_STATE_CHANGED",
  ts: now,
  node_id: addressOf(page.slug),
  state,
  ...(state === "FILTERED" && { links_accepted: varied(index, 4, 7), links_rejected: varied(index, 1, 4) }),
});

const pageScored = (page: SamplePage, index: number, now: number): CrawlMessage => ({
  type: "NODE_SCORED_DETAIL",
  ts: now,
  node_id: addressOf(page.slug),
  nlp_score: page.nlp,
  llm_score: page.llm,
  priority: priorityOf(page),
  priority_strategy: "PATHFINDING",
  nlp_breakdown: {
    target_similarity: page.nlp,
    contextual_consistency: page.nlp * 0.8,
    novelty_injection: 0.1 + (index % 4) * 0.05,
    lexical_overlap: page.nlp * 0.6,
    semantic_delta: -0.1 * (index % 3),
  },
});

const linkDecided = ({ parent, slug, decision, nlp }: SampleLink, now: number): CrawlMessage => ({
  type: "CANDIDATE_EVALUATED",
  ts: now,
  parent_id: addressOf(parent),
  decision,
  candidates: [{ url: addressOf(slug), nlp_score: nlp, nlp_breakdown: {} }],
});

function pageMessages(page: SamplePage, index: number, pace: Pace): TimedMessage[] {
  const found = PAGES_FROM_MS + index * pace.page;
  const passed = STAGES.slice(1, STAGES.indexOf(page.state) + 1);
  const messages: TimedMessage[] = [
    { afterMs: found, at: (now) => pageFound(page, index, now) },
    ...passed.map((state, step) => ({
      afterMs: found + (step + 1) * pace.state,
      at: (now: number) => pageMovedOn(page, state, index, now),
    })),
  ];
  if (page.parent !== null) {
    messages.push({ afterMs: found + pace.detail, at: (now) => pageScored(page, index, now) });
  }
  return messages;
}

/** Every message of the sample crawl; `grownTo` is the size of a grown one, 0 for the fixed one. */
export function sampleMessages(grownTo: number): TimedMessage[] {
  const pages = grownTo > 0 ? grownSample(grownTo) : SAMPLE_PAGES;
  const pace = grownTo > 0 ? paceFor(grownTo) : SMALL_PACE;
  const links = grownTo > 0 ? [] : SAMPLE_LINKS;
  return [
    { afterMs: SNAPSHOT_AT_MS, at: snapshot },
    ...pages.flatMap((page, index) => pageMessages(page, index, pace)),
    ...links.map((link, index) => ({
      afterMs: LINKS_FROM_MS + index * LINK_STEP_MS,
      at: (now: number) => linkDecided(link, now),
    })),
  ];
}
