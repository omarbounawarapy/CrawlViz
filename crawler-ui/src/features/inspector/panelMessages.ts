/** The words of the annotation panel and of its Overview, Scoring and Activity tabs. */
import type { NodeDetailRecord } from "../../../../docs/crawl_messages";
import { formatScore } from "../../shared/lib";

export const panelMessages = {
  annotation: "Annotation:",
  close: "Close annotation panel",
  views: "Annotation views",
  tabs: { overview: "Overview", why: "Why", skipped: "Skipped", scoring: "Scoring", activity: "Activity" },
  activityWithErrors: (errors: string) => `Activity (${errors})`,
} as const;

/** One sentence: why the crawler went to this page, from what the cascade recorded for it. */
export function whyFollowed(parentId: string | null, detail: NodeDetailRecord | undefined): string {
  if (parentId === null) return "Seed page: the crawl starts here, without scoring.";
  if (!detail) return "No scoring was recorded for this page.";
  const nlp = detail.nlp_score === null ? null : `NLP score ${formatScore("nlp", detail.nlp_score)} of 100`;
  if (detail.llm_score === null) return `Followed on NLP alone${nlp ? ` (${nlp})` : ""}; the LLM was not asked.`;
  return `The LLM rated this link ${formatScore("llm", detail.llm_score)} of 100${nlp ? `, after ${nlp}` : ""}.`;
}

export const overviewTabMessages = {
  address: "URL",
  state: "State",
  depth: "Depth",
  priority: "Queue priority",
  llmScore: "LLM score",
  parent: "Parent",
  noParent: "None (seed page)",
  selectParent: (name: string) => `${name}, the parent page: select it`,
  discovered: "Discovered",
  links: "Links found",
  linkCounts: (accepted: string, rejected: string) => `${accepted} accepted / ${rejected} rejected`,
  items: "Items stored",
  children: (count: string) => `Children (${count})`,
  noChildren: "Expanded with no surviving children.",
  notExpanded: "Not expanded yet.",
} as const;

export const scoringTabMessages = {
  notScored: "No cascade scoring recorded for this page.",
  seedsAreNotScored:
    "This is normal for a seed page. Seeds enter the graph directly, without going through the scoring cascade.",
  signals: "NLP signals, on a scale to 100",
  noSignals: "No sub-signal breakdown available.",
  nlpScore: "NLP score",
  llmScore: "LLM score",
  llmNotAsked: "skipped, trusted on NLP alone",
  priority: "Final priority",
  strategy: "Strategy",
} as const;

export const activityTabMessages = {
  errors: (count: string) => `Errors (${count})`,
  history: "Pipeline history",
  noHistory: "No pipeline events recorded for this page in the current event log.",
  phaseWith: (phase: string, detail: string) => `${phase}: ${detail}`,
} as const;
