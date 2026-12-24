import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import styles from "./Hint.module.css";

export interface HintProps {
  /** The explanation. */
  text: string;
  children: ReactNode;
}

/**
 * Words that explain themselves on hover, focus or tap. They are a real button, so the keyboard
 * reaches them; Escape, a press elsewhere, leaving them or moving focus away closes the
 * explanation (WCAG 1.4.13).
 */
export function Hint({ text, children }: HintProps) {
  const [open, setOpen] = useState(false);
  const explanationId = useId();
  const wrapper = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && wrapper.current?.contains(event.target)) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const show = () => {
    setOpen(true);
  };

  return (
    <span
      ref={wrapper}
      className={styles.hint}
      onMouseEnter={show}
      onMouseLeave={() => {
        setOpen(false);
      }}
    >
      {/* The explanation stays in the DOM while hidden, so the word is described on every
          focus; a tooltip trigger carries no expanded state. A press only ever opens it: on a
          touch screen the tap's emulated hover and focus open it first, so a toggle would shut
          it again at once. */}
      <button
        type="button"
        className={styles.trigger}
        aria-describedby={explanationId}
        onClick={show}
        onFocus={show}
        onBlur={(event) => {
          const next = event.relatedTarget;
          if (!(next instanceof Node && wrapper.current?.contains(next))) setOpen(false);
        }}
      >
        {children}
      </button>
      <span role="tooltip" id={explanationId} hidden={!open} className={styles.explanation}>
        {text}
      </span>
    </span>
  );
}
