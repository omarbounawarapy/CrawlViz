import type { CrawlPage, CrawlState } from "../crawl-session";
import { formatCount, formatRelativeTime, formatScore } from "../../shared/lib";
import { hostnameOf, pathOf, shortId } from "../../utils/formatters";
import { ChildList } from "./ChildList";
import { overviewTabMessages as copy } from "./panelMessages";
import Row from "./Row";
import StateBadge from "./StateBadge";
import styles from "./tabs.module.css";

// The backend sends times in Unix seconds.
const MS_PER_SECOND = 1000;
const ID_LENGTH = 12;

export interface OverviewTabProps {
  page: CrawlPage;
  pages: CrawlState["nodes"];
  /** The pages found on this one. */
  found: readonly CrawlPage[];
  onSelectPage: (pageId: string) => void;
}

function Parent({ page, pages, onSelectPage }: Omit<OverviewTabProps, "found">) {
  const parentId = page.parent_id;
  if (parentId === null) return copy.noParent;
  const url = pages.get(parentId)?.url;
  const name = url ? pathOf(url) || hostnameOf(url) : shortId(parentId, ID_LENGTH);
  return (
    <button
      type="button"
      className={styles.parent}
      aria-label={copy.selectParent(name)}
      onClick={() => {
        onSelectPage(parentId);
      }}
    >
      {name}
    </button>
  );
}

/** What the page is, where it came from and what it led to. */
export default function OverviewTab({ page, pages, found, onSelectPage }: OverviewTabProps) {
  const { links_accepted: accepted, links_rejected: rejected, items_accepted: items } = page;
  return (
    <>
      <dl className={styles.facts}>
        <dt className={styles.caption}>{copy.address}</dt>
        <dd className={styles.address}>{page.url}</dd>
        <Row label={copy.state} value={<StateBadge state={page.state} />} />
        <Row label={copy.depth} value={page.depth} />
        <Row label={copy.priority} value={formatScore("priority", page.priority)} />
        <Row label={copy.llmScore} value={formatScore("llm", page.llm_score)} />
        <Row label={copy.parent} value={<Parent page={page} pages={pages} onSelectPage={onSelectPage} />} />
        <Row
          label={copy.discovered}
          value={page.created_at ? formatRelativeTime(page.created_at * MS_PER_SECOND) : null}
        />
        <Row
          label={copy.links}
          value={accepted === undefined ? null : copy.linkCounts(formatCount(accepted), formatCount(rejected ?? 0))}
        />
        <Row label={copy.items} value={items === undefined ? null : formatCount(items)} />
      </dl>

      <h3 className={styles.heading}>{copy.children(formatCount(found.length))}</h3>
      {found.length === 0 ? (
        <p className={styles.note}>{page.state === "EXPANDED" ? copy.noChildren : copy.notExpanded}</p>
      ) : (
        <ChildList pages={found} onSelect={onSelectPage} />
      )}
    </>
  );
}
