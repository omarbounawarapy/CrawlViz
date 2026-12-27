/** What the landing page's sections are built from. */
import type { MouseEventHandler, ReactNode } from "react";
import styles from "./LandingParts.module.css";
import { landingMessages as copy } from "./messages";

/** Words, with what stands between backticks set as code. */
export function Prose({ children }: { children: string }) {
  return children.split("`").map((part, index) =>
    index % 2 === 1 ? (
      <code key={index} className={styles.code}>
        {part}
      </code>
    ) : (
      part
    ),
  );
}

export interface SectionProps {
  id: string;
  title: string;
  lead?: string;
  children: ReactNode;
}

export function Section({ id, title, lead, children }: SectionProps) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={styles.section}>
      <div className={styles.head}>
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {lead ? (
          <p className={styles.lead}>
            <Prose>{lead}</Prose>
          </p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export interface RowsProps {
  items: readonly { name: string; text: string }[];
  /** The order means something. */
  isOrdered?: boolean;
}

export function Rows({ items, isOrdered = false }: RowsProps) {
  const List = isOrdered ? "ol" : "ul";
  return (
    <List className={styles.rows}>
      {items.map(({ name, text }) => (
        <li key={name} className={styles.row}>
          <h3 className={styles.name}>{name}</h3>
          <p className={styles.text}>{text}</p>
        </li>
      ))}
    </List>
  );
}

/** A picture on a sheet with its caption under it. */
export function Figure({ caption, children }: { caption: ReactNode; children: ReactNode }) {
  return (
    <figure className={styles.figure}>
      {children}
      <figcaption className={styles.caption}>{caption}</figcaption>
    </figure>
  );
}

export interface ActionLinkProps {
  href: string;
  isPrimary?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}

/** A link that looks like a button. */
export function ActionLink({ href, isPrimary = false, onClick, children }: ActionLinkProps) {
  return (
    <a href={href} data-primary={isPrimary || undefined} className={styles.link} onClick={onClick}>
      {children}
    </a>
  );
}

/** A link to another site, which opens in a tab of its own and says so. */
export function OutsideLink({ href, className, children }: { href: string; className?: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className ?? styles.link}>
      {children}
      <span className="sr-only">{copy.newTab}</span>
    </a>
  );
}
