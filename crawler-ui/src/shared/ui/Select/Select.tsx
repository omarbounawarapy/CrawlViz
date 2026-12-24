import type { ComponentPropsWithRef } from "react";

import { classNames } from "../classNames";
import field from "../Field/Field.module.css";
import styles from "./Select.module.css";

export type SelectProps = ComponentPropsWithRef<"select">;

/** A choice from a short list, drawn as the text box beside it. Use it inside a Field, or give it an `aria-label`. */
export function Select({ className, children, ...rest }: SelectProps) {
  return (
    <select {...rest} className={classNames(field.input, styles.select, className)}>
      {children}
    </select>
  );
}
