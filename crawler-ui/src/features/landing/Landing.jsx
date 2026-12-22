import { Spider } from "../loading";
import Plate from "./Plate";
import { HowItDecides, Evidence, Replay, BlueprintFile, Limits } from "./LandingSections";
import "./landing.css";

const REPO = "https://github.com/omarbounawarapy/crawlviz";

function Logo() {
  return (
    <span className="lp-wordmark">
      <Spider size={28} />
      CrawlViz
    </span>
  );
}

export default function Landing({ onEnter, instant = false }) {
  const open = (demo) => (e) => {
    e.preventDefault();
    if (demo) {
      try {
        window.history.replaceState(null, "", `${window.location.pathname}?demo${window.location.hash}`);
      } catch {
        /* ignore */
      }
    }
    onEnter("/graph");
  };

  // The app routes on location.hash, so in-page anchors must scroll, not navigate.
  const jump = (id) => (e) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView?.({ behavior: calm ? "auto" : "smooth", block: "start" });
    el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  };

  return (
    <div className={instant ? "lp lp-instant" : "lp"}>
      <a className="lp-skip" href="#lp-main" onClick={jump("lp-main")}>
        Skip to content
      </a>
      <header className="lp-top">
        <Logo />
        <nav className="lp-nav" aria-label="Sections">
          <a href="#how" onClick={jump("how")}>
            How it decides
          </a>
          <a href="#evidence" onClick={jump("evidence")}>
            Evidence
          </a>
          <a href="#replay" onClick={jump("replay")}>
            Replay
          </a>
          <a href="#limits" onClick={jump("limits")}>
            Limits
          </a>
        </nav>
        <a className="lp-btn lp-btn-sm" href="#/graph" onClick={open(false)}>
          Open the graph
        </a>
      </header>

      <main id="lp-main">
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <h1>Crawl only the links worth following.</h1>
            <p className="lp-lead">
              CrawlViz is a topic-focused web crawler. It scores every candidate link before it is fetched, draws the
              crawl as a live graph, and keeps the reason for every decision so you can replay it.
            </p>
            <div className="lp-actions">
              <a className="lp-btn lp-btn-solid" href="#/graph" onClick={open(false)}>
                Open the graph
              </a>
              <a className="lp-btn" href="#/graph?demo" onClick={open(true)}>
                Load a sample replay
              </a>
            </div>
            <p className="lp-fine">Runs locally. Open source, Apache 2.0.</p>
          </div>
          <figure className="lp-plate">
            <Plate seed={12489193} branches={5} />
            <figcaption>
              Illustrative graph, not a real crawl. Circles that stand out more are further along; red rings mark links
              judged relevant.
            </figcaption>
          </figure>
        </section>

        <section className="lp-sec lp-drift" aria-labelledby="drift-h">
          <div className="lp-sec-head">
            <h2 id="drift-h">A breadth-first crawl has no idea what the page means.</h2>
            <p>
              Start from “Black Hole” on Wikipedia and a structural crawl drifts into science fiction and video games
              within a few hops. Those pages are densely linked to the seed and entirely off topic.
            </p>
          </div>
          <div className="lp-pair">
            <figure>
              <Plate seed={77} branches={7} compact selective={false} />
              <figcaption>
                <strong>Follow every link.</strong> The frontier grows by structure alone.
              </figcaption>
            </figure>
            <figure>
              <Plate seed={77} branches={7} compact />
              <figcaption>
                <strong>Follow the relevant ones.</strong> Low scorers are dropped before they are fetched.
              </figcaption>
            </figure>
          </div>
        </section>

        <HowItDecides />

        <Evidence />

        <Replay />

        <BlueprintFile />

        <Limits />

        <section className="lp-cta" aria-labelledby="cta-h">
          <h2 id="cta-h">Read why each page was followed or skipped.</h2>
          <p className="lp-run">
            Clone the repository, then run <code>make dev</code> and open <span className="num">localhost:5173</span>.
          </p>
          <div className="lp-actions">
            <a className="lp-btn lp-btn-solid" href="#/graph" onClick={open(false)}>
              Open the graph
            </a>
            <a className="lp-btn" href={REPO} target="_blank" rel="noreferrer">
              Read the source<span className="sr-only"> (opens GitHub in a new tab)</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <Logo />
        <span>Apache 2.0</span>
        <a href={REPO} target="_blank" rel="noreferrer">
          GitHub<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </footer>
    </div>
  );
}
