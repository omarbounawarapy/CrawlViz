import type { ReactNode } from "react";
import { Button } from "../../shared/ui";
import styles from "./TimelineDock.module.css";

const ICONS = {
  start: (
    <>
      <path d="M3.5 3v8" />
      <path d="M11 3 6 7l5 4z" />
    </>
  ),
  back: <path d="M9.5 3 4.5 7l5 4z" />,
  play: <path d="M4.5 3 11 7l-6.5 4z" />,
  pause: (
    <>
      <path d="M4.5 3v8" />
      <path d="M9.5 3v8" />
    </>
  ),
  forward: <path d="M4.5 3 9.5 7l-5 4z" transform="translate(1 0)" />,
  live: (
    <>
      <path d="M3 3 8 7l-5 4z" />
      <path d="M11 3v8" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export interface TransportButtonProps {
  label: string;
  icon: keyof typeof ICONS;
  onClick: () => void;
  disabled: boolean;
  /** For the button that is on or off; leave it out for the others. */
  pressed?: boolean;
}

/** One control of the replay, named by its label and drawn as its icon. */
export default function TransportButton({ label, icon, ...rest }: TransportButtonProps) {
  return (
    <Button {...rest} aria-label={label} title={label} className={styles.control}>
      <svg viewBox="0 0 14 14" aria-hidden="true" className={styles.icon}>
        {ICONS[icon]}
      </svg>
    </Button>
  );
}
