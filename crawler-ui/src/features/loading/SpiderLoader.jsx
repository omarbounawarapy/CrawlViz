import { useEffect, useRef, useState } from "react";
import { svgNumber } from "../../shared/lib";
import Spider from "./Spider";
import "./loading.css";

const TIPS = [
  "This screen only loads the app. No crawl is running.",
  "A local embedding pass runs first. It costs milliseconds.",
  "Only mid-confidence links reach the language model.",
  "Every decision is logged, so the crawl can be replayed.",
  "Red rings mark the links the crawler judged most promising.",
];

const SPOKES = 12;
const RINGS = 7;
const R = 300;
const C = 320;

// Web geometry: radial spokes plus sagging ring threads, all in one viewBox.
function buildWeb() {
  const spokes = [];
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2 - Math.PI / 2;
    spokes.push({ x: C + Math.cos(a) * R, y: C + Math.sin(a) * R, a });
  }
  const rings = [];
  for (let r = 1; r <= RINGS; r++) {
    const rad = (r / RINGS) ** 1.15 * R;
    let d = "";
    for (let i = 0; i <= SPOKES; i++) {
      const a = (i / SPOKES) * Math.PI * 2 - Math.PI / 2;
      const x = C + Math.cos(a) * rad;
      const y = C + Math.sin(a) * rad;
      if (i === 0) d += `M${svgNumber(x)} ${svgNumber(y)}`;
      else {
        const pa = ((i - 0.5) / SPOKES) * Math.PI * 2 - Math.PI / 2;
        const sag = rad * 0.965;
        d += ` Q${svgNumber(C + Math.cos(pa) * sag)} ${svgNumber(C + Math.sin(pa) * sag)} ${svgNumber(x)} ${svgNumber(y)}`;
      }
    }
    rings.push(d);
  }
  // A few dew nodes where threads cross; one is the relevance mark.
  const nodes = [];
  for (let r = 2; r <= RINGS; r += 2) {
    for (let i = r % 4 === 0 ? 1 : 0; i < SPOKES; i += 3) {
      const a = (i / SPOKES) * Math.PI * 2 - Math.PI / 2;
      const rad = (r / RINGS) ** 1.15 * R;
      nodes.push({ x: C + Math.cos(a) * rad, y: C + Math.sin(a) * rad, r });
    }
  }
  return { spokes, rings, nodes };
}

/**
 * Page-wide loading screen. `progress` is 0..1. When `done` becomes true the
 * overlay completes the bar, holds a beat, then lifts away and calls onExit.
 */
const web = buildWeb();

export default function SpiderLoader({ progress, done, onExit, onSkip, title = "CrawlViz" }) {
  const [tip, setTip] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const skipRef = useRef(null);
  const rootRef = useRef(null);

  // The overlay covers the page, so the page under it leaves the tab order and the
  // accessibility tree while it shows (WCAG 2.4.3), and focus starts on Skip.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const self = rootRef.current;
    const hidden = Array.from(self?.parentElement?.children ?? []).filter((el) => el !== self && !el.inert);
    hidden.forEach((el) => {
      el.inert = true;
    });
    const before = document.activeElement;
    skipRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prev;
      hidden.forEach((el) => {
        el.inert = false;
      });
      if (before && before !== document.body && document.contains(before)) before.focus?.({ preventScroll: true });
    };
  }, []);

  // Escape skips. Enter and Space reach Skip as an ordinary button press, so they never
  // activate a control hidden under the overlay.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onSkip?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);

  // A click anywhere on the overlay skips too. It is a pointer shortcut for the Skip button and
  // Escape, which are the keyboard paths, so the overlay is not made a control; the Skip button
  // handles its own press.
  useEffect(() => {
    const root = rootRef.current;
    const onClick = (e) => {
      if (!e.target.closest("button")) onSkip?.();
    };
    root?.addEventListener("click", onClick);
    return () => root?.removeEventListener("click", onClick);
  }, [onSkip]);

  useEffect(() => {
    const t = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 1500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!done) return undefined;
    const a = setTimeout(() => setLeaving(true), 450);
    const b = setTimeout(() => onExit?.(), 450 + 700);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [done, onExit]);

  const pct = Math.round(Math.min(1, Math.max(0, done ? 1 : progress)) * 100);

  return (
    <div
      ref={rootRef}
      className={`sl${leaving ? " sl-leaving" : ""}${pct >= 100 ? " sl-caught" : ""}`}
      role="status"
      aria-live="polite"
      aria-label="Loading CrawlViz"
    >
      <svg className="sl-web" viewBox="0 0 640 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g className="sl-rings" fill="none">
          {web.rings.map((d, i) => (
            <path key={i} d={d} pathLength="1" style={{ animationDelay: `${0.5 + i * 0.1}s` }} />
          ))}
        </g>
        <g className="sl-spokes">
          {web.spokes.map((s, i) => (
            <line
              key={i}
              x1={C}
              y1={C}
              x2={s.x}
              y2={s.y}
              pathLength="1"
              style={{ animationDelay: `${0.1 + i * 0.04}s` }}
            />
          ))}
        </g>
        <g className="sl-nodes">
          {web.nodes.map((n, i) => (
            <circle key={i} cx={n.x} cy={n.y} r={3 + (n.r % 3)} style={{ animationDelay: `${1 + i * 0.04}s` }} />
          ))}
        </g>
        <circle className="sl-target" cx={web.nodes[5]?.x ?? C} cy={web.nodes[5]?.y ?? C} r="12" />
      </svg>

      <div className="sl-center">
        <div className="sl-thread" />
        <div className="sl-spider">
          <Spider size={132} />
        </div>
      </div>

      <div className="sl-hud">
        <div className="sl-title">{title}</div>
        <div className="sl-bar" aria-hidden="true">
          <div className="sl-fill" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <div className="sl-row">
          <span className="sl-tip" key={tip} aria-hidden={pct < 100}>
            {pct >= 100 ? "Ready." : TIPS[tip]}
          </span>
          <button ref={skipRef} type="button" className="sl-skip" onClick={() => onSkip?.()}>
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
