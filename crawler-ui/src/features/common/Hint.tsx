import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import styles from "./Hint.module.css";

export interface HintProps {
  /** The explanation. */
  text: string;
  children: ReactNode;
}

function holds(element: RefObject<HTMLElement | null>, target: EventTarget | null): boolean {
  return target instanceof Node && element.current !== null && element.current.contains(target);
}

/** Calls `close` on Escape or a press outside `element`, while `open`. */
function useDismissal(element: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (!holds(element, event.target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [element, open, close]);
}

/**
 * Text that explains itself on hover, focus or tap. It is a real button, so the
 * keyboard reaches it, and Escape or a click elsewhere closes it.
 */
export function Hint({ text: explanation, children }: HintProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  const show = useCallback(() => {
    setOpen(true);
  }, []);
  const hide = useCallback(() => {
    setOpen(false);
  }, []);
  useDismissal(root, open, hide);

  return (
    <span ref={root} className={styles.hint} onMouseEnter={show} onMouseLeave={hide}>
      {/* The explanation is always in the DOM (hidden while closed), so the button is described
          by it on every focus, open or not; a tooltip trigger carries no expanded state. */}
      <button
        type="button"
        aria-describedby={id}
        className={styles.trigger}
        onClick={() => {
          setOpen(!open);
        }}
        onFocus={show}
        onBlur={(event) => {
          if (!holds(root, event.relatedTarget)) hide();
        }}
      >
        {children}
      </button>
      <span role="tooltip" id={id} hidden={!open} className={styles.bubble}>
        {explanation}
      </span>
    </span>
  );
}
