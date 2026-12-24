import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import { classNames } from "../classNames";
import styles from "./LongList.module.css";
import { rowsInView } from "./rowsInView";

const HEIGHT_BEFORE_MEASURING_PX = 600;
const DEFAULT_ROOT_FONT_PX = 16;

export interface LongListProps {
  /** The list's name for assistive tech. */
  label: string;
  count: number;
  /** One height for every row, so a row's place is known without drawing those above it. */
  rowHeightRem: number;
  /** A stable key for a row; its index when left out. */
  rowKey?: (index: number) => string | number;
  children: (index: number) => ReactNode;
  /** Keeps this row in view when it changes; null leaves the scrolling to the reader. */
  shownRow?: number | null;
  className?: string;
}

const pxPerRem = () =>
  Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || DEFAULT_ROOT_FONT_PX;

function useHeight(element: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(HEIGHT_BEFORE_MEASURING_PX);
  useEffect(() => {
    const measured = element.current;
    if (!measured || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      setHeight(measured.clientHeight || HEIGHT_BEFORE_MEASURING_PX);
    });
    observer.observe(measured);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return height;
}

/**
 * A scrolling list that draws only the rows in view and a few around them, for lists that grow
 * past a few hundred rows (PERF-2). Every row says its place in the whole list, and the row
 * that holds the focus stays drawn when it is scrolled away, so the focus is not lost.
 */
export function LongList(props: LongListProps) {
  const { label, count, rowHeightRem, rowKey, children, shownRow = null, className } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [focusedRow, setFocusedRow] = useState<number | null>(null);
  const height = useHeight(scroller);
  const rowHeight = rowHeightRem * pxPerRem();

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || shownRow === null) return;
    const top = shownRow * rowHeight;
    const visible = box.clientHeight || HEIGHT_BEFORE_MEASURING_PX;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + rowHeight > box.scrollTop + visible) box.scrollTop = top + rowHeight - visible;
    setScrollTop(box.scrollTop);
  }, [shownRow, rowHeight]);

  return (
    <div
      ref={scroller}
      className={classNames(styles.scroller, className)}
      onScroll={(event) => {
        setScrollTop(event.currentTarget.scrollTop);
      }}
    >
      <ol
        aria-label={label}
        className={styles.rows}
        style={{ "--row-height": `${String(rowHeightRem)}rem`, "--row-count": count } as CSSProperties}
        onBlur={() => {
          setFocusedRow(null);
        }}
      >
        {rowsInView({ count, rowHeight, scrollTop, height, focusedRow }).map((index) => (
          <li
            key={rowKey ? rowKey(index) : index}
            aria-setsize={count}
            aria-posinset={index + 1}
            className={styles.row}
            style={{ "--row": index } as CSSProperties}
            onFocus={() => {
              setFocusedRow(index);
            }}
          >
            {children(index)}
          </li>
        ))}
      </ol>
    </div>
  );
}
