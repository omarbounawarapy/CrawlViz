import { useEffect, type RefObject } from "react";

/**
 * While an overlay covers the page, takes the page under it out of the tab order and the
 * accessibility tree (WCAG 2.4.3), stops it scrolling, and starts focus on `first`. Focus goes back
 * to where it was when the overlay leaves.
 */
export function useCoveredPage(overlay: RefObject<HTMLElement | null>, first: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const covered = [...(overlay.current?.parentElement?.children ?? [])].filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element !== overlay.current && !element.inert,
    );
    for (const element of covered) element.inert = true;
    const before = document.activeElement;
    first.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      for (const element of covered) element.inert = false;
      if (before instanceof HTMLElement && before !== document.body && document.contains(before)) {
        before.focus({ preventScroll: true });
      }
    };
  }, [overlay, first]);
}
