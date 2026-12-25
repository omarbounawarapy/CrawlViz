import type { ReactNode, SVGProps } from "react";
import { ScrollRegion } from "../../common";
import styles from "./ExplainerFrame.module.css";
import sample from "./sampleData.json";

export interface ExplainerFrameProps {
  title: string;
  /** What the picture shows for the values now in the draft. */
  summary?: string;
  /** It shows the example crawl, which is then named under the title. */
  isExample?: boolean;
  children: ReactNode;
}

/** The frame of every picture beside the settings. */
export default function ExplainerFrame({ title, summary, isExample = false, children }: ExplainerFrameProps) {
  return (
    <figure className={styles.frame}>
      <figcaption>
        <span className={styles.title}>{title}</span>
        {isExample ? (
          <span className={styles.example}>Example crawl: target “{sample.strategyTarget.topic}”.</span>
        ) : null}
      </figcaption>
      {children}
      {summary ? (
        <p role="status" className={styles.summary}>
          {summary}
        </p>
      ) : null}
    </figure>
  );
}

/** A sentence on how to read a picture. */
export function PictureNote({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

export interface PictureProps extends SVGProps<SVGSVGElement> {
  /** Names the scrolling region around the drawing. */
  label: string;
  width: number;
  height: number;
}

/** A wide drawing in units of `width` by `height`. */
export function Picture({ label, width, height, children, ...svg }: PictureProps) {
  return (
    <ScrollRegion label={label}>
      <svg {...svg} viewBox={`0 0 ${String(width)} ${String(height)}`} className={styles.picture}>
        {children}
      </svg>
    </ScrollRegion>
  );
}

export interface PictureTextProps extends SVGProps<SVGTextElement> {
  tone?: "text" | "quiet" | "strong";
}

/** A label inside a drawing. */
export function PictureText({ tone = "text", ...text }: PictureTextProps) {
  return <text {...text} className={styles[tone]} />;
}
