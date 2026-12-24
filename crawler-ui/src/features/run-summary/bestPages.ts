/** What the summary reads of a page in the crawl's state. */
export interface SummaryPage {
  node_id: string;
  url: string;
  /** CREATED while the page was only found. */
  state: string;
  /** The page it was found on; none for the start page. */
  parent_id?: string | null;
}

export interface BestPage {
  page: SummaryPage;
  /** Raw, 0 to 1. */
  priority: number;
}

const FOUND_ONLY = "CREATED";

/** The `count` fetched pages with the highest priority, best first. */
export function bestPages(
  nodes: ReadonlyMap<string, SummaryPage>,
  details: Readonly<Partial<Record<string, { priority?: number | null }>>>,
  count: number,
): BestPage[] {
  const scored = [...nodes.values()].flatMap((page) => {
    const priority = details[page.node_id]?.priority;
    return page.state === FOUND_ONLY || priority == null ? [] : [{ page, priority }];
  });
  return scored.sort((a, b) => b.priority - a.priority).slice(0, count);
}
