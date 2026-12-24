import type { ReactNode } from "react";

import { Button } from "../Button/Button";
import { sharedUiMessages } from "../messages";
import styles from "./Layout.module.css";

/** Form fields two abreast, one below the other on a narrow screen. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

export interface GroupProps {
  title: ReactNode;
  /** Shows a button that takes the group away. */
  onRemove?: () => void;
  children: ReactNode;
}

/** One of several alike parts of a form (a seed page, a domain, a field): ruled above, no card. */
export function Group({ title, onRemove, children }: GroupProps) {
  return (
    <div className={styles.group}>
      <div className={styles.heading}>
        <span className={styles.title}>{title}</span>
        {onRemove ? (
          <Button variant="quiet" onClick={onRemove}>
            {sharedUiMessages.remove}
          </Button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
