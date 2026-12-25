import { useEffect, type RefObject } from "react";

/**
 * Escape skips an overlay, and so does a click anywhere on it: a shortcut for the pointer, so the
 * overlay is not made a control. A button on it handles its own press, and Enter and Space reach it
 * as an ordinary press, so they never activate a control hidden underneath.
 */
export function useSkip(overlay: RefObject<HTMLElement | null>, onSkip: () => void): void {
  useEffect(() => {
    const element = overlay.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onSkip();
    };
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element && event.target.closest("button"))) onSkip();
    };
    window.addEventListener("keydown", onKey);
    element?.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      element?.removeEventListener("click", onClick);
    };
  }, [overlay, onSkip]);
}
