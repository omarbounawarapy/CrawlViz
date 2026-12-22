// /theme/themes/plate.js
//
// The "plate" theme: cool paper, blue-black ink, hairline rules.
//
// Colour discipline (the whole point of the theme):
//   - Lifecycle stage is ONE neutral ink ramp, ordered by lightness
//     (lighter = earlier, darker = further along). No hue to memorise.
//   - Vermilion (`relevance`) is reserved for relevance -- how promising the
//     crawler judged a link. It appears nowhere else.
//   - Structural role and outcome ride on shape and stroke, never on hue
//     (see features/graph/GraphView.jsx).
// Text pairs below are >= 4.5:1 on `background.primary`.
//
// Every colour is a custom property from shared/theme/tokens.css, so the reader's theme (light or
// night) applies without a render. A canvas cannot read these: use `activeColors()` there.

const paper = "var(--color-paper)";
const sheet = "var(--color-sheet)";
const rule = "var(--color-rule)";
const ink = "var(--color-ink)";
const ink2 = "var(--color-ink-2)";
const muted = "var(--color-muted)";
const vermilion = "var(--color-vermilion)";
// Non-text marks that must be seen (control borders, graph edges, chart lines) are >= 3:1.
const control = "var(--color-control)";

const plate = {
  colors: {
    background: { primary: paper, panel: sheet, border: rule },
    control,
    text: { primary: ink, secondary: ink2, muted },

    accent: {
      blue: ink,
      blueDim: ink2,
      gold: ink2,
      green: ink,
      red: "var(--color-plum-error)",
      purple: ink2,
    },

    relevance: {
      mark: vermilion,
      tint: "color-mix(in srgb, var(--color-vermilion) 10%, transparent)",
      ramp: [
        "color-mix(in srgb, var(--color-vermilion) 18%, var(--color-sheet))",
        "color-mix(in srgb, var(--color-vermilion) 45%, var(--color-sheet))",
        "color-mix(in srgb, var(--color-vermilion) 75%, var(--color-sheet))",
        vermilion,
      ],
    },

    state: {
      // Fills: one neutral ramp, lightness = progress through the lifecycle.
      CREATED: "var(--color-row-rule)",
      FETCHED: "var(--color-stage-fetched)",
      FILTERED: "var(--color-stage-filtered)",
      SCORED: "var(--color-stage-scored)",
      EXPANDED: ink,
      // Candidate decisions (never full nodes) -- drawn as squares.
      DROPPED: "transparent",
      TRUSTED: ink2,
      ERROR: "var(--color-plum-error)",
      label: {
        CREATED: "var(--color-stage-created-stroke)",
        FETCHED: "var(--color-stage-scored)",
        FILTERED: "var(--color-stage-filtered-stroke)",
        SCORED: "var(--color-stage-scored-stroke)",
        EXPANDED: ink,
        DROPPED: muted,
        TRUSTED: ink2,
        ERROR: "var(--color-plum-error)",
      },
      glow: {
        CREATED: "transparent",
        FETCHED: "transparent",
        FILTERED: "transparent",
        SCORED: "transparent",
        EXPANDED: "transparent",
        DROPPED: "transparent",
        TRUSTED: "transparent",
        ERROR: "transparent",
      },
    },

    pipeline: { idle: "var(--color-stage-fetched)", active: ink2, completed: ink, failed: "var(--color-plum-error)" },

    status: {
      running: {
        bg: "color-mix(in srgb, var(--color-ink) 6%, transparent)",
        border: "color-mix(in srgb, var(--color-ink) 35%, transparent)",
        dot: ink,
      },
      stopped: {
        bg: "color-mix(in srgb, var(--color-ink) 4%, transparent)",
        border: "color-mix(in srgb, var(--color-ink) 25%, transparent)",
        dot: ink2,
      },
      idle: {
        bg: "color-mix(in srgb, var(--color-ink) 4%, transparent)",
        border: "color-mix(in srgb, var(--color-ink) 25%, transparent)",
        dot: muted,
      },
    },

    replay: {
      bg: "color-mix(in srgb, var(--color-ink) 6%, transparent)",
      border: "color-mix(in srgb, var(--color-ink) 45%, transparent)",
      text: ink,
      currentRow: "color-mix(in srgb, var(--color-ink) 7%, transparent)",
    },

    edge: control,
    arrow: "var(--color-stage-scored)",
    nodeText: ink2,
    rowBorder: "var(--color-row-rule)",
    scrubber: control,
  },

  spacing: { xs: "4px", sm: "8px", md: "12px", lg: "16px", xl: "24px" },

  typography: {
    fontMono: "'Public Sans', system-ui, sans-serif", // legacy key: the UI face
    fontData: "'JetBrains Mono', ui-monospace, monospace",
    fontDisplay: "'Source Serif 4', Georgia, serif",
    size: { xxs: "11px", xs: "12px", sm: "12px", md: "13px", lg: "15px", xl: "22px", xxl: "30px" },
    weight: { normal: 400, medium: 500, semibold: 600, bold: 700 },
    letterSpacing: { tight: "0", normal: "0", wide: "0.02em", wider: "0.04em" },
  },

  radii: { sm: "2px", md: "3px", lg: "4px", full: "50%" },

  shadows: {
    panel: "0 1px 2px rgba(15,27,45,0.08), 0 8px 24px rgba(15,27,45,0.10)",
    glow: "0 0 0",
  },

  shell: {
    background: paper,
    surface: sheet,
    border: rule,
    scrollTrack: paper,
    textPrimary: ink2,
    textBright: ink,
    textMuted: muted,
    textDim: muted,
    accentTeal: ink,
  },
};

export default plate;
