import { getTheme } from "../../theme";
import { Button, TextInput } from "../common";
import { Chip } from "../../shared/ui";

const theme = getTheme();

/** Search, the Advanced switch and the actions on the draft; it stays on screen while the page scrolls. */
export default function SettingsToolbar({
  settings,
  running,
  query,
  onQuery,
  matchCount,
  showAdvanced,
  onToggleAdvanced,
}) {
  const { dirty, blocked, saving } = settings;
  return (
    <div
      style={{
        position: "sticky",
        top: 0,
        zIndex: 2,
        background: theme.colors.background.primary,
        padding: "8px 0",
        display: "flex",
        gap: 10,
        alignItems: "center",
        flexWrap: "wrap",
        borderBottom: `1px solid ${theme.colors.rowBorder}`,
      }}
    >
      <label htmlFor="config-search" style={{ fontSize: 13, fontWeight: 600 }}>
        Search settings
      </label>
      <TextInput
        id="config-search"
        type="search"
        placeholder="e.g. user agent"
        value={query}
        aria-describedby={query ? "config-search-count" : undefined}
        onChange={(e) => onQuery(e.target.value)}
        style={{ width: "min(220px, 100%)" }}
      />
      <span id="config-search-count" role="status" className="sr-only">
        {query ? `${matchCount} ${matchCount === 1 ? "setting matches" : "settings match"}` : ""}
      </span>
      <Chip pressed={showAdvanced} onClick={onToggleAdvanced}>
        Advanced
      </Chip>
      <span style={{ flex: 1 }} />
      {dirty && (
        <span style={{ fontSize: 13, color: theme.colors.text.secondary }}>
          Unsaved in {settings.unsavedIn.join(", ")}. Changes in every section are saved together.
        </span>
      )}
      <Button variant="quiet" disabled={!dirty} onClick={settings.revert}>
        Revert
      </Button>
      {running && (
        <Button disabled={!settings.hasLive || blocked || saving} onClick={settings.applyLive}>
          Apply live
        </Button>
      )}
      <Button variant="primary" disabled={!dirty || blocked || saving} onClick={settings.save}>
        {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
      </Button>
    </div>
  );
}
