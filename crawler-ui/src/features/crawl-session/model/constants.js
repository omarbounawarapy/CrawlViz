// Re-exported from nodeStates.js (the single source of truth) under its historical array-shaped name,
// so existing consumers (MetricsPanel, Legend, useDemoMode) that iterate
// it with .forEach/.map keep working unchanged.
export { NODE_STATE_ORDER as NODE_STATES } from "./nodeStates";

export const TYPE_BADGE = {
  SNAPSHOT_FULL: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "Snapshot",
  },
  NODE_ADDED: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "Added",
  },
  NODE_STATE_CHANGED: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "State",
  },
  NODE_EXPANDED: {
    bg: "color-mix(in srgb, var(--color-ink) 12%, var(--color-sheet))",
    fg: "var(--color-ink)",
    label: "Expanded",
  },
  SUBSYSTEM_STATUS: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "Status",
  },
  SETTINGS_CHANGED: {
    bg: "color-mix(in srgb, var(--color-ink) 12%, var(--color-sheet))",
    fg: "var(--color-ink)",
    label: "Settings",
  },
  CRAWL_STOPPED: {
    bg: "color-mix(in srgb, var(--color-plum-error) 10%, var(--color-sheet))",
    fg: "var(--color-plum-error)",
    label: "Stopped",
  },
  __WS_CONNECTED: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "Connected",
  },
  __USER_STOPPED: {
    bg: "color-mix(in srgb, var(--color-plum-error) 10%, var(--color-sheet))",
    fg: "var(--color-plum-error)",
    label: "You stopped it",
  },
  __CRAWL_ENDED: {
    bg: "color-mix(in srgb, var(--color-plum-error) 10%, var(--color-sheet))",
    fg: "var(--color-plum-error)",
    label: "Ended",
  },
  __WS_DISCONNECTED: {
    bg: "color-mix(in srgb, var(--color-plum-error) 10%, var(--color-sheet))",
    fg: "var(--color-plum-error)",
    label: "Disconnected",
  },
  // V2 additions
  PIPELINE_EVENT: {
    bg: "color-mix(in srgb, var(--color-ink) 6%, var(--color-sheet))",
    fg: "var(--color-ink-2)",
    label: "Pipeline",
  },
  CANDIDATE_EVALUATED: {
    bg: "color-mix(in srgb, var(--color-ink) 12%, var(--color-sheet))",
    fg: "var(--color-ink)",
    label: "Candidates",
  },
  NODE_SCORED_DETAIL: {
    bg: "color-mix(in srgb, var(--color-ink) 12%, var(--color-sheet))",
    fg: "var(--color-ink)",
    label: "Scored",
  },
  NODE_ERROR: {
    bg: "color-mix(in srgb, var(--color-plum-error) 10%, var(--color-sheet))",
    fg: "var(--color-plum-error)",
    label: "Error",
  },
};

// V1 used this as a hard allowlist and silently dropped anything not in
// it -- meaning every new backend message type needed a coordinated edit
// here *and* in the reducer *and* in TYPE_BADGE before it became visible
// anywhere. eventNormalizer.js no
// longer filters against this; it's kept only as the set TYPE_BADGE falls
// back from, so a still-unrecognized `type` renders as a labeled generic
// badge instead of a blank one.
export const KNOWN_TYPES = new Set(Object.keys(TYPE_BADGE));
