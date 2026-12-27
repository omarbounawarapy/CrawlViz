import type { ComponentPropsWithRef, ReactNode } from "react";
import { classNames } from "../classNames";
import styles from "./Checkbox.module.css";

export interface CheckboxProps extends Omit<ComponentPropsWithRef<"input">, "type" | "onChange" | "children"> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The words beside the box, which tick it too. Without them it needs an `aria-label` or `aria-labelledby`. */
  children?: ReactNode;
}

/** The plate's tick box, with its label. `className` goes to the outermost element. */
export function Checkbox({ onChange, children, className, ...rest }: CheckboxProps) {
  const hasWords = children !== undefined;
  const box = (
    <input
      {...rest}
      type="checkbox"
      onChange={(event) => {
        onChange(event.target.checked);
      }}
      className={hasWords ? styles.box : classNames(styles.box, styles.alone, className)}
    />
  );
  if (!hasWords) return box;
  return (
    <label className={classNames(styles.choice, className)}>
      {box}
      {children}
    </label>
  );
}
