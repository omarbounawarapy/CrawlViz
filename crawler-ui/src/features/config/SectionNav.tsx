import { getTheme } from "../../theme";

const theme = getTheme();

/**
 * Narrow screens swap the side index for this select. Choosing opens the section, and the hint
 * says so before the choice is made (WCAG 3.2.2).
 */
export function SectionPicker({ entries, current, onOpen }) {
  return (
    <div className="config-section-select" style={{ marginBottom: 16 }}>
      <label htmlFor="config-section" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
        Section
      </label>
      <select
        id="config-section"
        aria-describedby="config-section-hint"
        value={current.slug}
        onChange={(e) => onOpen(e.target.value)}
        style={{
          minHeight: 44,
          width: "100%",
          fontSize: 15,
          padding: "0 10px",
          borderRadius: theme.radii.sm,
          border: `1px solid ${theme.colors.control}`,
          background: theme.colors.background.panel,
          color: theme.colors.text.primary,
        }}
      >
        {entries.map((entry) => (
          <option key={entry.slug} value={entry.slug}>
            {entry.name}
          </option>
        ))}
      </select>
      <div id="config-section-hint" style={{ fontSize: 13, color: theme.colors.text.muted, marginTop: 4 }}>
        Choosing a section opens it.
      </div>
    </div>
  );
}

/** The side index of sections; no section is current while a search shows rows from all of them. */
export function SectionIndex({ entries, current, searching, onOpen }) {
  return (
    <nav
      aria-label="Configuration sections"
      style={{ width: 200, flexShrink: 0, position: "sticky", top: 0, alignSelf: "flex-start", paddingTop: 76 }}
    >
      <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
        {entries.map((entry) => {
          const active = !searching && entry.slug === current.slug;
          return (
            <li key={entry.slug}>
              <a
                href={`#/config/${entry.slug}`}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  onOpen(entry.slug);
                }}
                style={{
                  display: "inline-block",
                  minHeight: 24,
                  fontSize: active ? 16 : 14,
                  fontWeight: active ? 700 : 400,
                  color: active ? theme.colors.text.primary : theme.colors.text.secondary,
                  textDecoration: "none",
                  paddingBottom: 2,
                  borderBottom: `2px solid ${active ? theme.colors.accent.blue : "transparent"}`,
                }}
              >
                {entry.name}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
