/** The landing page's sections: the problem, how the crawler decides, the evidence, replay, blueprints, limits. */
import { THEME_NAMES, type ThemeName } from "../../shared/theme";
import { useFocusableWhenScrolling } from "../common";
import { Figure, Prose, Rows, Section } from "./LandingParts";
import styles from "./LandingSections.module.css";
import { BLUEPRINT_EXCERPT, landingMessages as copy } from "./messages";
import Plate from "./Plate";

const DRIFT_PLATE = { seed: 77, branches: 7, isCompact: true };
const CELLS = 100;

function Caption({ name, text }: { name: string; text: string }) {
  return (
    <>
      <strong className={styles.strong}>{name}</strong> {text}
    </>
  );
}

export function Drift() {
  const { title, lead, everyLink, selective } = copy.drift;
  return (
    <Section id="drift" title={title} lead={lead}>
      <div className={styles.pair}>
        <Figure caption={<Caption {...everyLink} />}>
          <Plate {...DRIFT_PLATE} isSelective={false} isStill />
        </Figure>
        <Figure caption={<Caption {...selective} />}>
          <Plate {...DRIFT_PLATE} isStill />
        </Figure>
      </div>
    </Section>
  );
}

export function HowItDecides() {
  const { title, lead, steps } = copy.how;
  return (
    <Section id="how" title={title} lead={lead}>
      <Rows items={steps} isOrdered />
    </Section>
  );
}

export function Evidence() {
  const { title, lead, picture, caption, caveat } = copy.evidence;
  return (
    <Section id="evidence" title={title} lead={lead}>
      <figure className={styles.below}>
        <div className={styles.cells} role="img" aria-label={picture}>
          {Array.from({ length: CELLS }, (_, index) => (
            <span key={index} className={styles.cell} data-visited={index === 0 || undefined} />
          ))}
        </div>
        <figcaption className={styles.caption}>{caption}</figcaption>
      </figure>
      <p className={styles.caveat}>
        <Prose>{caveat}</Prose>
      </p>
    </Section>
  );
}

/** The workspace in the reader's theme. The other picture is not drawn, so it is not loaded either. */
function WorkspacePicture({ theme }: { theme: ThemeName }) {
  return (
    <img
      className={styles.picture}
      data-picture={theme}
      src={`/workspace-${theme}.webp`}
      width="1440"
      height="900"
      loading="lazy"
      alt={copy.replay.picture}
    />
  );
}

export function Replay() {
  const { title, lead, caption } = copy.replay;
  return (
    <Section id="replay" title={title} lead={lead}>
      <div className={styles.below}>
        <Figure caption={caption}>
          {THEME_NAMES.map((theme) => (
            <WorkspacePicture key={theme} theme={theme} />
          ))}
        </Figure>
      </div>
    </Section>
  );
}

export function BlueprintFile() {
  const { title, lead, excerpt, caption } = copy.blueprint;
  // It takes keyboard focus only while it scrolls sideways, as it does on a narrow screen.
  const scroller = useFocusableWhenScrolling<HTMLPreElement>();
  return (
    <Section id="blueprint" title={title} lead={lead}>
      <pre ref={scroller} className={styles.excerpt} role="region" aria-label={excerpt}>
        {BLUEPRINT_EXCERPT}
      </pre>
      <p className={styles.caption}>
        <Prose>{caption}</Prose>
      </p>
    </Section>
  );
}

export function Limits() {
  const { title, items } = copy.limits;
  return (
    <Section id="limits" title={title}>
      <Rows items={items} />
    </Section>
  );
}
