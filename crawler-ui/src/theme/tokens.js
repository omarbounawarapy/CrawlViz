// /theme/tokens.js
// Base token shape — all themes must implement these keys.
//
// `colors.state` holds the five stages of a page (docs/crawl_messages.ts, NodeState), DROPPED and
// TRUSTED for links the cascade decided on without the LLM, and ERROR, which marks a page that
// had an error at some stage and is no stage itself.

export const tokenShape = {
  colors: {
    background: {
      primary: null, // root app background
      panel: null, // sidebar / panel surfaces
      border: null, // dividers and borders
    },
    control: null, // borders and marks that must reach 3:1 (WCAG 1.4.11)
    text: {
      primary: null,
      secondary: null,
      muted: null,
    },
    accent: {
      blue: null,
      blueDim: null,
      gold: null,
      green: null,
      red: null,
      purple: null,
    },
    state: {
      // node state colors (fill)
      CREATED: null,
      FETCHED: null,
      FILTERED: null,
      SCORED: null,
      EXPANDED: null,
      // cascade candidate pseudo-states (never full nodes -- see above)
      DROPPED: null,
      TRUSTED: null,
      // indicator, not a lifecycle state (see module docstring)
      ERROR: null,
      // node state label / stroke colors
      label: {
        CREATED: null,
        FETCHED: null,
        FILTERED: null,
        SCORED: null,
        EXPANDED: null,
        DROPPED: null,
        TRUSTED: null,
        ERROR: null,
      },
      // node glow colors
      glow: {
        CREATED: null,
        FETCHED: null,
        FILTERED: null,
        SCORED: null,
        EXPANDED: null,
        DROPPED: null,
        TRUSTED: null,
        ERROR: null,
      },
    },
    // pipeline stage lifecycle indicators (Pipeline Monitor) -- reuses the
    // same semantic-status idea as `status` below rather than introducing
    // per-stage hues, consistent with "pick one accent, don't multiply
    // colors".
    pipeline: {
      idle: null,
      active: null,
      completed: null,
      failed: null,
    },
    status: {
      running: { bg: null, border: null, dot: null },
      stopped: { bg: null, border: null, dot: null },
      idle: { bg: null, border: null, dot: null },
    },
    replay: {
      bg: null,
      border: null,
      text: null,
    },
  },
  spacing: {
    xs: null,
    sm: null,
    md: null,
    lg: null,
    xl: null,
  },
  typography: {
    fontMono: null,
    fontDisplay: null,
    size: {
      xxs: null,
      xs: null,
      sm: null,
      md: null,
      lg: null,
      xl: null,
    },
    weight: {
      normal: null,
      medium: null,
      semibold: null,
      bold: null,
    },
    letterSpacing: {
      tight: null,
      normal: null,
      wide: null,
      wider: null,
    },
  },
  radii: {
    sm: null,
    md: null,
    lg: null,
    full: null,
  },
  shadows: {
    panel: null,
    glow: null,
  },
  shell: {
    background: null,
    surface: null,
    border: null,
    scrollTrack: null,
    textPrimary: null,
    textBright: null,
    textMuted: null,
    textDim: null,
    accentTeal: null,
  },
};
