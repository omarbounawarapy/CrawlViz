import { useState } from "react";
import { formatCount } from "../../shared/lib";
import { Button } from "../../shared/ui";
import { SKIP_REASONS, skippedMessages as copy, skippedNotes } from "./messages";
import { RecordedPage } from "./RecordedPage";
import type { CrawlSource, PageRef } from "./pageRecord";
import { fetchSkippedLinks, type SkipReason, type SkippedLink, type SkippedLinks } from "./skippedLinks";
import styles from "./SkippedTab.module.css";

const LINKS_PER_STEP = 25;
const REASONS = Object.keys(SKIP_REASONS) as SkipReason[];

export interface SkippedTabProps {
  page: PageRef;
  source: CrawlSource;
  /** Changes with the state of the page and of the crawl. */
  revision: string;
}

/** The links of the page that were not followed, by reason, with the scores that decided it. */
export function SkippedTab({ page, source, revision }: SkippedTabProps) {
  return (
    <RecordedPage page={page} source={source} load={fetchSkippedLinks} revision={revision}>
      {(skipped) => <SkippedList skipped={skipped} />}
    </RecordedPage>
  );
}

function SkippedList({ skipped }: { skipped: SkippedLinks }) {
  const { links, undecided } = skipped;
  return (
    <>
      {links.length === 0 && <p>{undecided > 0 ? copy.noneYet : copy.none}</p>}
      {skippedNotes(skipped).map((note) => (
        <p key={note}>{note}</p>
      ))}
      {links.length > 0 && <p>{copy.scale}</p>}
      {REASONS.map((reason) => {
        const ofReason = links.filter((link) => link.reason === reason);
        return ofReason.length > 0 && <ReasonGroup key={reason} reason={reason} links={ofReason} />;
      })}
    </>
  );
}

function ReasonGroup({ reason, links }: { reason: SkipReason; links: SkippedLink[] }) {
  const [shown, setShown] = useState(LINKS_PER_STEP);
  const { title, meaning } = SKIP_REASONS[reason];
  const left = links.length - shown;
  return (
    <section>
      <h3 className={styles.heading}>
        {title} ({formatCount(links.length)})
      </h3>
      <p>{meaning}</p>
      <ul className={styles.links}>
        {links.slice(0, shown).map((link) => (
          <li key={link.url}>
            <span className={styles.url}>{link.url}</span>
            <span className={styles.scores}>
              {link.nlp_score !== null && <span>{copy.nlpScore(link.nlp_score)}</span>}
              {link.llm_score !== null && <span>{copy.llmScore(link.llm_score)}</span>}
            </span>
            {link.error && <span className={styles.error}>{link.error}</span>}
          </li>
        ))}
      </ul>
      {left > 0 && (
        <Button
          onClick={() => {
            setShown(shown + LINKS_PER_STEP);
          }}
        >
          {copy.showMore(Math.min(left, LINKS_PER_STEP))}
        </Button>
      )}
    </section>
  );
}
