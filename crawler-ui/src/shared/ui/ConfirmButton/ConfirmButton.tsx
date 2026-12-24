import { useEffect, useRef, useState } from "react";

import { Button, type ButtonProps } from "../Button/Button";
import { sharedUiMessages } from "../messages";

export interface ConfirmButtonProps extends Omit<
  ButtonProps,
  "children" | "onBlur" | "onClick" | "onKeyDown" | "pressed" | "ref" | "variant"
> {
  label: string;
  /** What the second press does. */
  confirmLabel: string;
  onConfirm: () => void;
}

/**
 * A destructive action that needs two presses: the first arms it and says what the second
 * will do, the second runs it (WCAG 3.3.4). It stays armed until it is pressed, loses
 * focus, or Escape is pressed; there is no timer to race (2.2.1).
 */
export function ConfirmButton({ label, confirmLabel, onConfirm, ...rest }: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Safari gives a pressed button no focus, and without it Escape and blur would not arrive.
  useEffect(() => {
    if (armed) button.current?.focus();
  }, [armed]);
  return (
    <Button
      {...rest}
      ref={button}
      variant={armed ? "danger" : "outline"}
      aria-label={armed ? sharedUiMessages.pressAgain(confirmLabel) : rest["aria-label"]}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
      onBlur={() => {
        setArmed(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !armed) return;
        event.preventDefault();
        setArmed(false);
      }}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
