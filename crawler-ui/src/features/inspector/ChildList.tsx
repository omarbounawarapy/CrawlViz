import { classNames, LongList } from "../../shared/ui";
import { hostnameOf, pathOf } from "../../utils/formatters";
import styles from "./ChildList.module.css";
import StateBadge from "./StateBadge";

const ROW_HEIGHT_REM = 1.75;

export interface ChildPage {
  node_id: string;
  url: string;
  state: string;
}

/** The pages found on this one; pressing one selects it. */
export function ChildList({ pages, onSelect }: { pages: readonly ChildPage[]; onSelect: (nodeId: string) => void }) {
  return (
    <LongList
      label="Children"
      count={pages.length}
      rowHeightRem={ROW_HEIGHT_REM}
      rowKey={(row) => pages[row]?.node_id ?? row}
      className={styles.children}
    >
      {(row) => {
        const page = pages[row];
        if (!page) return null;
        return (
          <button
            type="button"
            className={classNames("focus-box", styles.child)}
            onClick={() => {
              onSelect(page.node_id);
            }}
          >
            <span className={styles.name}>{pathOf(page.url) || hostnameOf(page.url)}</span>
            <StateBadge state={page.state} />
          </button>
        );
      }}
    </LongList>
  );
}
