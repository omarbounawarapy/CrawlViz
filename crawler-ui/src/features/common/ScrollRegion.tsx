import type { CSSProperties, ReactNode } from "react";
import { classNames } from "../../shared/ui";
import styles from "./ScrollRegion.module.css";
import useFocusableWhenScrolling from "./useFocusableWhenScrolling";

export interface ScrollRegionProps {
  /** Names the region, as it can take focus. */
  label: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * A wide table's sideways scroller. On a narrow screen the table scrolls inside it, so while it
 * scrolls the scroller takes keyboard focus (arrow keys scroll it) and carries a name (WCAG 2.1.1, 1.4.10).
 */
export default function ScrollRegion({ label, className, style, children }: ScrollRegionProps) {
  const ref = useFocusableWhenScrolling();
  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      className={classNames("focus-box", styles.region, className)}
      style={style}
    >
      {children}
    </div>
  );
}
