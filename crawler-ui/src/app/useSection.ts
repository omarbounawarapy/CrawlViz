import { useCallback, useEffect } from "react";
import { useRoute } from "../hooks/useRoute";
import { SECTION_IDS, SECTIONS, type SectionId } from "./sections";

/** Addresses of former pages that are panels of the graph page now. */
export type GraphPanel = "overview" | "pipeline" | "timeline";
const GRAPH_PANELS: readonly GraphPanel[] = ["overview", "pipeline", "timeline"];
const NOT_FOUND_TITLE = "Page not found";

export interface CurrentSection {
  /** The first part of the address. */
  route: string;
  /** Null when no page has that address. */
  section: SectionId | null;
  /** The panel an old address asks for. */
  panel: GraphPanel | null;
  goTo: (section: SectionId) => void;
}

/** The page in the address, which is also the browser's title (WCAG 2.4.2). */
export function useSection(): CurrentSection {
  const { path, navigate } = useRoute();
  const route = path.replace(/^\//, "").split("/")[0] || "graph";
  const panel = GRAPH_PANELS.find((name) => name === route) ?? null;
  const section = panel ? "graph" : (SECTION_IDS.find((id) => id === route) ?? null);

  useEffect(() => {
    document.title = `${section ? SECTIONS[section].title : NOT_FOUND_TITLE} · CrawlViz`;
  }, [section]);

  const goTo = useCallback(
    (id: SectionId) => {
      navigate(`/${id}`);
    },
    [navigate],
  );
  return { route, section, panel, goTo };
}
