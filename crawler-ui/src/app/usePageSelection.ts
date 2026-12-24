import { useCallback, useState } from "react";
import type { CrawlPage, CrawlState } from "../features/crawl-session";

const FIRST_TAB = "overview";
const SKIPPED_TAB = "skipped";

export interface PageSelection {
  page: CrawlPage | null;
  tab: string;
  setTab: (tab: string) => void;
  select: (page: Pick<CrawlPage, "node_id">) => void;
  selectId: (pageId: string) => void;
  /** Shows the page a skipped link is on, at its list of skipped links. */
  showSkipped: (link: { parent_id: string }) => void;
  clear: () => void;
  /** Clears the selection and hands focus back to the page in the graph, not to the document. */
  close: () => void;
}

function focusInGraph(pageId: string | null): void {
  const mark = pageId === null ? null : `g.node-group[data-node-id="${CSS.escape(pageId)}"]`;
  const target = (mark && document.querySelector<SVGGElement>(mark)) ?? document.getElementById("main");
  if (target) target.focus();
}

/** The page the reader looks at, and the tab of its annotation. */
export function usePageSelection(nodes: CrawlState["nodes"]): PageSelection {
  const [pageId, setPageId] = useState<string | null>(null);
  const [tab, setTab] = useState(FIRST_TAB);

  const select = useCallback((page: Pick<CrawlPage, "node_id">) => {
    setPageId(page.node_id);
  }, []);
  const showSkipped = useCallback((link: { parent_id: string }) => {
    setPageId(link.parent_id);
    setTab(SKIPPED_TAB);
  }, []);
  const clear = useCallback(() => {
    setPageId(null);
  }, []);
  const close = useCallback(() => {
    setPageId(null);
    requestAnimationFrame(() => {
      focusInGraph(pageId);
    });
  }, [pageId]);

  const page = pageId === null ? null : (nodes.get(pageId) ?? null);
  return { page, tab, setTab, select, selectId: setPageId, showSkipped, clear, close };
}
