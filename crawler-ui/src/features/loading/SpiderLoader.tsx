import { useEffect, useRef, useState } from "react";
import { Button } from "../../shared/ui";
import { loadingMessages as copy } from "./messages";
import Spider from "./Spider";
import styles from "./SpiderLoader.module.css";
import { useCoveredPage } from "./useCoveredPage";
import { useSkip } from "./useSkip";
import Web from "./Web";

const SPIDER_PX = 132;
const TIP_MS = 1500;
/** How long the finished screen stays, and how long it then takes to lift. */
const HOLD_MS = 450;
const LEAVE_MS = 700;

/** The place in the list of tips, which moves on by itself. */
function useTip(): number {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % copy.tips.length);
    }, TIP_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return index;
}

/** Once `isDone`, holds the finished screen a beat, lifts it and calls `onExit`; says whether it is lifting. */
function useLeaving(isDone: boolean, onExit: () => void): boolean {
  const [isLeaving, setIsLeaving] = useState(false);
  useEffect(() => {
    if (!isDone) return undefined;
    const lift = setTimeout(() => {
      setIsLeaving(true);
    }, HOLD_MS);
    const exit = setTimeout(onExit, HOLD_MS + LEAVE_MS);
    return () => {
      clearTimeout(lift);
      clearTimeout(exit);
    };
  }, [isDone, onExit]);
  return isLeaving;
}

export interface SpiderLoaderProps {
  /** 0 to 1. */
  progress: number;
  isDone: boolean;
  /** The screen has gone. */
  onExit: () => void;
  onSkip: () => void;
}

/** The start screen: it covers the page until the app is ready or the reader skips it. */
export default function SpiderLoader({ progress, isDone, onExit, onSkip }: SpiderLoaderProps) {
  const overlay = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const tip = useTip();
  const isLeaving = useLeaving(isDone, onExit);
  useCoveredPage(overlay, skip);
  useSkip(overlay, onSkip);
  const share = isDone ? 1 : Math.min(1, Math.max(0, progress));

  return (
    <div
      ref={overlay}
      className={styles.loader}
      data-leaving={isLeaving || undefined}
      role="status"
      aria-label={copy.label}
    >
      <Web isFound={isDone} />
      <div className={styles.centre}>
        <div className={styles.thread} />
        <div className={styles.spider}>
          <Spider size={SPIDER_PX} isWalking />
        </div>
      </div>
      <div className={styles.panel}>
        <div className={styles.title}>{copy.title}</div>
        <div className={styles.bar} aria-hidden="true">
          <div className={styles.fill} style={{ transform: `scaleX(${String(share)})` }} />
        </div>
        <div className={styles.foot}>
          {/* The tips pass by too fast to be read out; that the app is ready is said. */}
          <span key={tip} className={styles.tip} aria-hidden={!isDone}>
            {isDone ? copy.ready : copy.tips[tip]}
          </span>
          <Button ref={skip} onClick={onSkip}>
            {copy.skip}
          </Button>
        </div>
      </div>
    </div>
  );
}
