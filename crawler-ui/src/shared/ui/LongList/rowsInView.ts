export interface ListView {
  count: number;
  /** Pixels, as are the two below. */
  rowHeight: number;
  scrollTop: number;
  height: number;
  focusedRow: number | null;
}

// Drawn above and below the view, so a quick scroll or the Tab key does not meet an empty list.
const SPARE_ROWS = 8;

/** The rows to draw, by index and in order: those in view, some spare ones and the focused one. */
export function rowsInView({ count, rowHeight, scrollTop, height, focusedRow }: ListView): number[] {
  const inView = Math.ceil(height / rowHeight);
  // A list that got shorter can still be scrolled past its new end until the browser catches up.
  const top = Math.min(Math.floor(scrollTop / rowHeight), Math.max(count - inView, 0));
  const first = Math.max(top - SPARE_ROWS, 0);
  const last = Math.min(top + inView + SPARE_ROWS, count - 1);
  const rows = Array.from({ length: Math.max(last - first + 1, 0) }, (_, i) => first + i);
  if (focusedRow === null || focusedRow >= count) return rows;
  if (focusedRow < first) return [focusedRow, ...rows];
  return focusedRow > last ? [...rows, focusedRow] : rows;
}
