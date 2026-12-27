import { useEffect, useRef, type PointerEvent } from "react";

const HOLD_DELAY_MS = 400;
const HOLD_EVERY_MS = 70;

/**
 * Handlers for a button that acts once when pressed and again and again while it is held. A
 * press acts on release (the click), so sliding off the button cancels it (WCAG 2.5.2).
 */
export function useHoldToRepeat<Argument>(act: (argument: Argument) => void) {
  const latestAct = useRef(act);
  const delay = useRef<ReturnType<typeof setTimeout>>(undefined);
  const interval = useRef<ReturnType<typeof setInterval>>(undefined);
  const repeated = useRef(false);

  useEffect(() => {
    latestAct.current = act;
  });

  const stop = () => {
    clearTimeout(delay.current);
    clearInterval(interval.current);
  };
  useEffect(() => stop, []);

  return (argument: Argument) => ({
    onPointerDown: (event: PointerEvent) => {
      if (event.button > 0) return;
      stop();
      repeated.current = false;
      delay.current = setTimeout(() => {
        repeated.current = true;
        latestAct.current(argument);
        interval.current = setInterval(() => {
          latestAct.current(argument);
        }, HOLD_EVERY_MS);
      }, HOLD_DELAY_MS);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onClick: () => {
      // The click that ends a hold adds nothing to what the hold did.
      if (!repeated.current) latestAct.current(argument);
      repeated.current = false;
    },
  });
}
