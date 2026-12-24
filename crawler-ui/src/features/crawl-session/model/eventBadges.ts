import type { CrawlEvent } from "./crawlEvents";

export interface EventBadge {
  bg: string;
  fg: string;
  label: string;
}

const tinted = (colour: string, share: number) => `color-mix(in srgb, ${colour} ${String(share)}%, var(--color-sheet))`;

const routine = (label: string): EventBadge => ({
  bg: tinted("var(--color-ink)", 6),
  fg: "var(--color-ink-2)",
  label,
});
const notable = (label: string): EventBadge => ({ bg: tinted("var(--color-ink)", 12), fg: "var(--color-ink)", label });
const ending = (label: string): EventBadge => ({
  bg: tinted("var(--color-plum-error)", 10),
  fg: "var(--color-plum-error)",
  label,
});

/** The tag each type of event wears in the timeline. */
export const TYPE_BADGE: Readonly<Record<Exclude<CrawlEvent["type"], "__STATUS_BOARD">, EventBadge>> = {
  SNAPSHOT_FULL: routine("Snapshot"),
  NODE_ADDED: routine("Added"),
  NODE_STATE_CHANGED: routine("State"),
  NODE_EXPANDED: notable("Expanded"),
  SUBSYSTEM_STATUS: routine("Status"),
  SETTINGS_CHANGED: notable("Settings"),
  CRAWL_STOPPED: ending("Stopped"),
  __WS_CONNECTED: routine("Connected"),
  __USER_STOPPED: ending("You stopped it"),
  __CRAWL_ENDED: ending("Ended"),
  __WS_DISCONNECTED: ending("Disconnected"),
  PIPELINE_EVENT: routine("Pipeline"),
  CANDIDATE_EVALUATED: notable("Candidates"),
  NODE_SCORED_DETAIL: notable("Scored"),
  NODE_ERROR: ending("Error"),
};
