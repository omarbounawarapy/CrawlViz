import type { ReactNode } from "react";
import { Spider } from "../features/loading";
import styles from "./Shell.module.css";
import ThemeSelect from "./ThemeSelect";
import { appMessages as copy } from "./messages";
import { SECTION_IDS, SECTIONS, type SectionId } from "./sections";

const MAIN_ID = "main";
const WORDMARK_SPIDER_PX = 26;

export interface ShellProps {
  /** Null for an address that is no page. */
  activeSection: SectionId | null;
  onNavigate: (section: SectionId) => void;
  /** A section with errors to look at wears a mark. */
  alertOn: SectionId | null;
  /** What the crawl is doing, at the right end of the top rule. */
  status: ReactNode;
  /** The strips under the top rule. */
  banner: ReactNode;
  children: ReactNode;
  /** The panel docked beside the page. */
  inspector: ReactNode;
}

/** The way back to the landing page. */
function Wordmark() {
  return (
    <a href="#/" title={copy.home} className={styles.wordmark}>
      <Spider size={WORDMARK_SPIDER_PX} className="wordmark-spider" />
      CrawlViz
    </a>
  );
}

function Sections({
  activeSection,
  onNavigate,
  alertOn,
}: Pick<ShellProps, "activeSection" | "onNavigate" | "alertOn">) {
  return (
    <nav aria-label={copy.sections} className={styles.sections}>
      {SECTION_IDS.map((id) => (
        <button
          key={id}
          type="button"
          className={styles.section}
          aria-current={id === activeSection ? "page" : undefined}
          title={SECTIONS[id].question}
          onClick={() => {
            onNavigate(id);
          }}
        >
          {SECTIONS[id].label}
          {id === alertOn && <span role="img" aria-label={copy.hasErrors} className={styles.alert} />}
        </button>
      ))}
    </nav>
  );
}

/** The frame around every page: the top rule, the strips under it, the page and the panel beside it. */
export default function Shell(props: ShellProps) {
  const { activeSection, onNavigate, alertOn, status, banner, children, inspector } = props;
  return (
    <div className={styles.shell}>
      <a
        className="skip-link"
        href={`#${MAIN_ID}`}
        onClick={(event) => {
          event.preventDefault(); // the address holds the page
          document.getElementById(MAIN_ID)?.focus();
        }}
      >
        {copy.skipToContent}
      </a>
      <header className={styles.header}>
        <Wordmark />
        <Sections activeSection={activeSection} onNavigate={onNavigate} alertOn={alertOn} />
        <div className={styles.spacer} />
        {status}
        <ThemeSelect />
      </header>
      {banner}
      <main id={MAIN_ID} tabIndex={-1} className={styles.main}>
        <div className={styles.page}>{children}</div>
        {inspector}
      </main>
    </div>
  );
}
