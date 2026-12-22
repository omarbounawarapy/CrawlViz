/** The landing page's text sections: how the crawler decides, the evidence, replay, blueprints and limits. */
import { useFocusableWhenScrolling } from "../common";

// A code block that scrolls sideways on a narrow screen takes keyboard focus only while it does.
function CodeExcerpt({ label, children }) {
  const ref = useFocusableWhenScrolling();
  return (
    <pre ref={ref} className="lp-code" role="region" aria-label={label}>
      <code>{children}</code>
    </pre>
  );
}

export function HowItDecides() {
  return (
    <section id="how" className="lp-sec" aria-labelledby="how-h">
      <div className="lp-sec-head">
        <h2 id="how-h">Two stages, so the expensive one stays rare.</h2>
        <p>
          Every candidate link runs the same cascade. Cheap judgment first, costly judgment only where it is needed.
        </p>
      </div>
      <ol className="lp-rows">
        <li>
          <h3>Embed locally</h3>
          <p>
            A sentence-embedding model on your machine scores each link against the topic in milliseconds, with no
            network call. Clear wins and clear misses are decided here.
          </p>
        </li>
        <li>
          <h3>Ask a language model, on a budget</h3>
          <p>
            Only a strategy-dependent sample of the mid-confidence links is sent to an LLM. The budget stops LLM cost
            and latency from slowing the crawl.
          </p>
        </li>
        <li>
          <h3>Write down why</h3>
          <p>
            Each score, its signals and the decision go into an event log. Select a page on the graph and read the
            reason as a one-sentence annotation.
          </p>
        </li>
      </ol>
    </section>
  );
}

export function Evidence() {
  return (
    <section id="evidence" className="lp-sec lp-evidence" aria-labelledby="ev-h">
      <div className="lp-sec-head">
        <h2 id="ev-h">On the reference run, about one link in a hundred was worth a visit.</h2>
        <p>
          A wikimd.org crawl identified <span className="num">50,828</span> links and explored{" "}
          <span className="num">539</span> of them. That narrows the search space while keeping the graph’s topical
          structure.
        </p>
      </div>
      <figure className="lp-cells">
        <div
          className="lp-cells-grid"
          role="img"
          aria-label="One hundred cells, one filled: about 1 in 100 links was explored."
        >
          {Array.from({ length: 100 }, (_, i) => (
            <i key={i} className={i === 0 ? "on" : ""} />
          ))}
        </div>
        <figcaption>
          <span className="num">539</span> explored of <span className="num">50,828</span> identified. Each cell is one
          link in a hundred.
        </figcaption>
      </figure>
      <p className="lp-caveat">
        This is a structural observation. The evaluation reports no precision or recall against ground-truth labels, and
        CrawlViz does not claim to beat other approaches. Method and numbers are in{" "}
        <code>docs/07-research-and-evaluation.md</code>.
      </p>
    </section>
  );
}

export function Replay() {
  return (
    <section id="replay" className="lp-sec lp-replay" aria-labelledby="re-h">
      <div className="lp-sec-head">
        <h2 id="re-h">Live and history are the same view.</h2>
        <p>
          The interface is built by replaying an event log through a reducer. Drag the timeline back and the graph
          returns to how it looked, with the same annotations. Errors sit on the scrubber as marked ticks.
        </p>
      </div>
      <figure className="lp-shot">
        <img
          src="/workspace-sample.webp"
          width="1440"
          height="900"
          loading="lazy"
          alt="The CrawlViz graph workspace showing a sample crawl: pages as circles, red rings and scores on the most relevant, and a timeline scrubber along the bottom."
        />
        <figcaption>The workspace, loaded with the built-in synthetic sample. Not a real crawl.</figcaption>
      </figure>
    </section>
  );
}

export function BlueprintFile() {
  return (
    <section className="lp-sec" aria-labelledby="bp-h">
      <div className="lp-sec-head">
        <h2 id="bp-h">Each crawl is set by a blueprint file you can read.</h2>
        <p>
          Sources, topic, extraction rules and limits live in a declarative JSON file. The repository ships two:
          <code> templates/wikiMD.json</code> and <code>templates/isi.json</code>. A six-step editor builds them for
          you.
        </p>
      </div>
      <CodeExcerpt label="Excerpt of templates/wikiMD.json">{`{
  "target_topic": "Type 2 Diabetes",
  "seeds": [{ "url": "https://www.wikimd.org/wiki/Diabetes" }],
  "scoring": { "strategy": "TOPICAL" },
  "extraction": { "mode": "document" }
}`}</CodeExcerpt>
      <p className="lp-small">
        Excerpt of <code>templates/wikiMD.json</code>.
      </p>
    </section>
  );
}

export function Limits() {
  return (
    <section id="limits" className="lp-sec" aria-labelledby="lim-h">
      <div className="lp-sec-head">
        <h2 id="lim-h">What it is not.</h2>
      </div>
      <ul className="lp-rows lp-limits">
        <li>
          <h3>Single process</h3>
          <p>One asyncio process with a local SQLite store. It is not distributed.</p>
        </li>
        <li>
          <h3>Research scope</h3>
          <p>Each scoring decision can be traced. It is not built to crawl the web at scale.</p>
        </li>
        <li>
          <h3>Desktop first</h3>
          <p>The graph workspace is designed for desktop screens.</p>
        </li>
      </ul>
    </section>
  );
}
