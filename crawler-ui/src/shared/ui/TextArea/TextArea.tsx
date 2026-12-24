import type { ComponentPropsWithRef } from "react";

import { classNames } from "../classNames";
import field from "../Field/Field.module.css";
import styles from "./TextArea.module.css";

export interface TextAreaProps extends ComponentPropsWithRef<"textarea"> {
  /** Draws the plum edge; `aria-invalid` from a Field sets it too. */
  invalid?: boolean;
  /** Sets the text in the data face, for JSON and prompts. */
  code?: boolean;
}

/** A text box of several lines, drawn as the text box beside it. Use it inside a Field, or give it an `aria-label`. */
export function TextArea({ invalid, code, className, ...rest }: TextAreaProps) {
  const flagged = invalid === true || rest["aria-invalid"] === true || rest["aria-invalid"] === "true";
  return (
    <textarea
      {...rest}
      aria-invalid={flagged || undefined}
      className={classNames(field.input, styles.area, code && styles.code, className)}
    />
  );
}
