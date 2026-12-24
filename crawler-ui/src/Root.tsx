import { useCallback, useEffect, useRef, useState } from "react";
import App from "./App";
import { GlossaryScope } from "./features/config";
import { Landing } from "./features/landing";
import { SpiderLoader } from "./features/loading";
import { useRoute } from "./hooks/useRoute";

const BOOT_MS = 1200; // long enough for the spider to land and the ring to close
const ENTER_MS = 900;
/** A font request that hangs must not hold the page. */
const FONTS_WAIT_MS = 1200;
/** How far the bar runs before the app is ready. */
const WAITING_SHARE = 0.94;
const SEEN_KEY = "crawlviz:boot-seen";

// The boot screen plays once per browser session; returning to the page is instant.
function firstBoot(): boolean {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false;
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* storage blocked: show it */
  }
  return true;
}

// Eases toward WAITING_SHARE over `ms`, then snaps to 1 once `ready`. The bar is a
// timed reveal, not a measurement: the app has no real load phases to report.
function useTimedProgress(active: boolean, ms: number, ready: boolean): number {
  const [progress, setProgress] = useState(0);
  const start = useRef(0);
  useEffect(() => {
    if (!active) return undefined;
    start.current = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start.current) / ms);
      setProgress(WAITING_SHARE * (1 - (1 - t) ** 2));
      frame = requestAnimationFrame(tick);
    };
    let frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [active, ms]);
  return ready ? 1 : progress;
}

export default function Root() {
  const { path, navigate } = useRoute();
  const isLanding = path === "/" || path === "/welcome";
  // null = idle, "boot" = first paint, "enter" = landing -> app
  // The entrance plays once per session. On a reload everything is simply there.
  const [playIntro] = useState(firstBoot);
  const [loading, setLoading] = useState<"boot" | "enter" | null>(playIntro ? "boot" : null);
  const [ready, setReady] = useState(false);
  const [pendingTo, setPendingTo] = useState<string | null>(null);

  const progress = useTimedProgress(loading !== null, loading === "enter" ? ENTER_MS : BOOT_MS, ready);

  useEffect(() => {
    if (!loading) return undefined;
    let cancelled = false;
    const minTime = new Promise((r) => setTimeout(r, loading === "enter" ? ENTER_MS : BOOT_MS));
    // jsdom has no document.fonts.
    const loaded = (document as Partial<Document>).fonts?.ready;
    const fonts = Promise.race([loaded, new Promise((r) => setTimeout(r, FONTS_WAIT_MS))]);
    void Promise.all([minTime, fonts]).then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [loading]);

  // The app sets a title per section; the landing page and the boot screen keep the plain name.
  useEffect(() => {
    if (isLanding) document.title = "CrawlViz";
  }, [isLanding]);

  const enter = useCallback((to: string) => {
    setReady(false);
    setPendingTo(to);
    setLoading("enter");
  }, []);

  const onExit = useCallback(() => {
    if (pendingTo) {
      navigate(pendingTo);
      window.scrollTo(0, 0);
      setPendingTo(null);
    }
    setLoading(null);
  }, [pendingTo, navigate]);

  return (
    <>
      {isLanding ? (
        <Landing onEnter={enter} instant={!playIntro} />
      ) : (
        <GlossaryScope>
          <App />
        </GlossaryScope>
      )}
      {loading && (
        <SpiderLoader
          progress={progress}
          done={ready}
          onExit={onExit}
          onSkip={() => {
            setReady(true);
          }}
        />
      )}
    </>
  );
}
