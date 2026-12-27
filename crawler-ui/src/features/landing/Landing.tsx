import type { MouseEvent } from "react";
import { matchesMedia } from "../../shared/lib";
import { Spider } from "../loading";
import styles from "./Landing.module.css";
import { ActionLink, Figure, OutsideLink, Prose } from "./LandingParts";
import { BlueprintFile, Drift, Evidence, HowItDecides, Limits, Replay } from "./LandingSections";
import { landingMessages as copy } from "./messages";
import Plate from "./Plate";

const REPOSITORY = "https://github.com/omarbounawarapy/crawlviz";
const WORDMARK_SPIDER_PX = 28;
const GRAPH = "/graph";
const HERO_PLATE = { seed: 12489193, branches: 5 };

const MAIN = "landing-main";
const NAV_SECTIONS = [
  { id: "how", name: copy.how.nav },
  { id: "evidence", name: copy.evidence.nav },
  { id: "replay", name: copy.replay.nav },
  { id: "limits", name: copy.limits.nav },
];

const opensElsewhere = ({ ctrlKey, metaKey, shiftKey }: MouseEvent) => ctrlKey || metaKey || shiftKey;

/** The address holds the page of the app, so a link within this page scrolls instead of changing it. */
const jumpTo = (id: string) => (event: MouseEvent) => {
  event.preventDefault();
  const section = document.getElementById(id);
  if (!section) return;
  const isCalm = matchesMedia("(prefers-reduced-motion: reduce)");
  section.scrollIntoView({ behavior: isCalm ? "auto" : "smooth", block: "start" });
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
};

function Wordmark() {
  return (
    <span className={styles.wordmark}>
      <Spider size={WORDMARK_SPIDER_PX} />
      {copy.name}
    </span>
  );
}

function Header({ onOpen }: { onOpen: (event: MouseEvent) => void }) {
  return (
    <header className={styles.header}>
      <Wordmark />
      <nav className={styles.nav} aria-label={copy.sections}>
        {NAV_SECTIONS.map(({ id, name }) => (
          <a key={id} href={`#${id}`} className={styles.section} onClick={jumpTo(id)}>
            {name}
          </a>
        ))}
      </nav>
      <ActionLink href={`#${GRAPH}`} onClick={onOpen}>
        {copy.openGraph}
      </ActionLink>
    </header>
  );
}

export interface LandingProps {
  /** Goes to a page of the app. */
  onEnter: (path: string) => void;
  /** Without the entrance, as on a reload. */
  instant?: boolean;
}

export default function Landing({ onEnter, instant = false }: LandingProps) {
  const open = (event: MouseEvent) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    onEnter(GRAPH);
  };
  const openSample = (event: MouseEvent) => {
    if (opensElsewhere(event)) return;
    window.history.replaceState(null, "", `${window.location.pathname}?demo${window.location.hash}`);
    open(event);
  };
  const openGraph = (
    <ActionLink href={`#${GRAPH}`} isPrimary onClick={open}>
      {copy.openGraph}
    </ActionLink>
  );

  return (
    <div className={styles.landing}>
      <a className="skip-link" href={`#${MAIN}`} onClick={jumpTo(MAIN)}>
        {copy.skip}
      </a>
      <Header onOpen={open} />
      <main id={MAIN}>
        <section className={styles.hero}>
          <div>
            <h1 className={styles.headline}>{copy.hero.title}</h1>
            <p className={styles.lead}>{copy.hero.lead}</p>
            <div className={styles.actions}>
              {openGraph}
              <ActionLink href={`?demo#${GRAPH}`} onClick={openSample}>
                {copy.loadSample}
              </ActionLink>
            </div>
            <p className={styles.fine}>{copy.hero.fine}</p>
          </div>
          <Figure caption={copy.hero.caption}>
            <Plate {...HERO_PLATE} isStill={instant} />
          </Figure>
        </section>
        <Drift />
        <HowItDecides />
        <Evidence />
        <Replay />
        <BlueprintFile />
        <Limits />
        <section className={styles.start} aria-labelledby="start-title">
          <h2 id="start-title" className={styles.invitation}>
            {copy.start.title}
          </h2>
          <p className={styles.run}>
            <Prose>{copy.start.how}</Prose>
          </p>
          <div className={styles.actions}>
            {openGraph}
            <OutsideLink href={REPOSITORY}>{copy.start.source}</OutsideLink>
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <Wordmark />
        <span>{copy.licence}</span>
        <OutsideLink href={REPOSITORY} className={styles.source}>
          {copy.github}
        </OutsideLink>
      </footer>
    </div>
  );
}
