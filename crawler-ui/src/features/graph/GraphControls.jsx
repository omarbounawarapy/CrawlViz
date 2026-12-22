import { formatCount } from "../../shared/lib";
import { getTheme } from "../../theme";

const theme = getTheme();

// ── Filter bar: URL search + excluded-candidate toggle + fold control ──────
export default function GraphControls({
  showCandidates,
  onToggleCandidates,
  candidateCount,
  search,
  onSearch,
  fold,
  matches,
  annotation,
}) {
  return (
    <div
      className="graph-controls"
      style={{
        position: "absolute",
        top: 16,
        left: 16,
        zIndex: 6,
        display: "flex",
        alignItems: "center",
        gap: 16,
        flexWrap: "wrap",
        maxWidth: "calc(100% - 32px)",
        background: theme.colors.background.panel,
        border: `1px solid ${theme.colors.background.border}`,
        borderRadius: theme.radii.lg,
        padding: "8px 12px",
        fontFamily: theme.typography.fontMono,
      }}
    >
      {/* The toolbar floats over the plate, so its label is for assistive tech; the placeholder is an example. */}
      <label htmlFor="graph-find" className="sr-only">
        Find a page by URL
      </label>
      <input
        id="graph-find"
        type="search"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="Find a URL…"
        className="find-input"
        style={{
          background: "transparent",
          borderTop: "none",
          borderLeft: "none",
          borderRight: "none",
          borderBottom: `1px solid ${theme.colors.text.muted}`,
          padding: "3px 2px",
          fontSize: 13,
          color: theme.colors.text.primary,
          width: 180,
          maxWidth: "100%",
        }}
      />
      <p role="status" className="sr-only">
        {search.trim() ? `${matches} ${matches === 1 ? "page matches" : "pages match"}` : ""}
      </p>
      {candidateCount > 0 && (
        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            color: theme.colors.text.secondary,
            cursor: "pointer",
          }}
        >
          <input type="checkbox" checked={showCandidates} onChange={(e) => onToggleCandidates(e.target.checked)} />
          Show {candidateCount} links the crawler skipped
        </label>
      )}
      {annotation && (
        <button
          type="button"
          onClick={() => document.getElementById(annotation)?.focus()}
          style={{
            minHeight: 26,
            padding: "0 10px",
            borderRadius: theme.radii.md,
            fontSize: 12,
            fontWeight: 600,
            background: "transparent",
            color: theme.colors.text.primary,
            border: `1px solid ${theme.colors.text.primary}`,
          }}
        >
          Read the annotation
        </button>
      )}
      {fold && (
        <span
          style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: theme.colors.text.secondary }}
        >
          {fold.folded ? (
            <>
              Showing the {formatCount(fold.shown)} most important of {formatCount(fold.total)} pages, so each stays
              legible.
            </>
          ) : (
            <>Showing all {formatCount(fold.total)} pages.</>
          )}
          <button
            type="button"
            onClick={fold.onToggle}
            style={{
              minHeight: 26,
              padding: "0 10px",
              borderRadius: theme.radii.md,
              fontSize: 12,
              fontWeight: 600,
              background: "transparent",
              color: theme.colors.text.primary,
              border: `1px solid ${theme.colors.text.primary}`,
            }}
          >
            {fold.folded ? "Show all" : "Fold to important"}
          </button>
        </span>
      )}
    </div>
  );
}
