import { Spider } from "../features/loading";
import { getTheme } from "../theme";
import CrawlStatusBar from "./CrawlStatusBar";
import ThemeSelect from "./ThemeSelect";

const theme = getTheme();
const { shell, typography: type } = theme;

// Flat, labelled navigation. The graph is the home view; the old Overview,
// Pipeline and Timeline sections now live inside it as the Measurements
// drawer and the timeline bar (see App.jsx).
const SECTIONS = [
  { id: "graph", label: "Graph", question: "Why did the crawler traverse here?" },
  { id: "run", label: "Run", question: "What am I about to run, and what did the last run do?" },
  { id: "runs", label: "Runs", question: "What did earlier crawls do?" },
  { id: "blueprints", label: "Blueprints", question: "What is this crawl configured to do?" },
  { id: "data", label: "Data", question: "What did the crawler extract?" },
  { id: "config", label: "Config", question: "What assumptions is this crawl operating under?" },
  { id: "benchmark", label: "Benchmark", question: "Does the cascade beat the baselines, and at what cost?" },
];

// The wordmark is also the way back to the landing page.
function Wordmark() {
  return (
    <a
      href="#/"
      title="CrawlViz home"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        textDecoration: "none",
        fontFamily: type.fontDisplay,
        fontSize: 20,
        fontWeight: 600,
        color: shell.textBright,
        letterSpacing: "-0.01em",
      }}
    >
      <Spider size={26} className="wordmark-spider" />
      CrawlViz
    </a>
  );
}

function NavTab({ section, active, onClick, hasAlert }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      title={section.question}
      style={{
        position: "relative",
        minHeight: 48,
        padding: "0 14px",
        flexShrink: 0,
        background: "transparent",
        borderTop: "none",
        borderLeft: "none",
        borderRight: "none",
        borderBottom: `2px solid ${active ? shell.textBright : "transparent"}`,
        color: active ? shell.textBright : shell.textPrimary,
        fontSize: 14,
        fontWeight: active ? 600 : 500,
      }}
    >
      {section.label}
      {hasAlert && (
        <span
          role="img"
          aria-label="has errors"
          style={{
            position: "absolute",
            top: 12,
            right: 4,
            width: 6,
            height: 6,
            background: theme.colors.accent.red,
          }}
        />
      )}
    </button>
  );
}

/**
 * Shell -- the persistent frame: one top rule, the content, and an optional
 * docked annotation panel.
 *
 * Props:
 *   activeSection, onNavigate(sectionId)
 *   status, connectionStatus, stopReason, stoppedByUser, summary (short right-aligned fact line)
 *   errorCount: lights a mark on the Run tab
 *   measuresOpen, onToggleMeasures: the Measurements drawer toggle
 *   banner: optional full-width strip under the top rule (sample-mode notice)
 *   children: the active section's content
 *   inspector: optional docked right-hand annotation panel
 */
export default function Shell({
  activeSection,
  onNavigate,
  status,
  connectionStatus,
  stopReason,
  stoppedByUser = false,
  summary,
  errorCount = 0,
  measuresOpen,
  onToggleMeasures,
  onShowErrors,
  onStop,
  banner,
  children,
  inspector,
}) {
  // Crawl status and the WebSocket only mean something on the live pages; the
  // others talk to the REST API, which this indicator says nothing about.
  const live = activeSection === "graph" || activeSection === "run";
  return (
    <div
      className="shell"
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: shell.background,
        fontFamily: type.fontMono,
        overflow: "hidden",
      }}
    >
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <header
        className="shell-header"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          height: 48,
          flexShrink: 0,
          padding: "0 20px",
          background: shell.surface,
          borderBottom: `1px solid ${shell.border}`,
        }}
      >
        <Wordmark />
        <nav aria-label="Sections" className="shell-nav" style={{ display: "flex", alignItems: "stretch", height: 48 }}>
          {SECTIONS.map((section) => (
            <NavTab
              key={section.id}
              section={section}
              active={section.id === activeSection}
              onClick={() => onNavigate(section.id)}
              hasAlert={section.id === "run" && errorCount > 0}
            />
          ))}
        </nav>

        <div className="shell-spacer" style={{ flex: 1 }} />

        <CrawlStatusBar
          live={live}
          status={status}
          connectionStatus={connectionStatus}
          stopReason={stopReason}
          stoppedByUser={stoppedByUser}
          summary={summary}
          errorCount={errorCount}
          measuresOpen={measuresOpen}
          onToggleMeasures={onToggleMeasures}
          onShowErrors={onShowErrors}
          onStop={onStop}
        />
        <ThemeSelect />
      </header>

      {banner}

      <main
        id="main"
        tabIndex={-1}
        style={{ outline: "none", flex: 1, minHeight: 0, display: "flex", overflow: "hidden", position: "relative" }}
      >
        <div style={{ flex: 1, minWidth: 0, overflow: "hidden", position: "relative", background: shell.background }}>
          {children}
        </div>
        {inspector}
      </main>
    </div>
  );
}
