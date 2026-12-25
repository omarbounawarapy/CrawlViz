import styles from "./ContextExample.module.css";
import ExplainerFrame, { PictureNote } from "./ExplainerFrame";
import { nlpMessages as copy } from "./nlpMessages";
import sample from "./sampleData.json";
import { linkContext } from "./topkModel";

/** `link_context_length`: how much of the text around a link the scorer sees. */
export default function ContextExample({ length }: { length: number }) {
  const { text, anchor } = sample.context;
  const used = linkContext(text, anchor, Math.max(length, 1));
  const start = text.indexOf(used);
  const summary = used.includes(anchor) ? copy.contextKept(used) : copy.contextCut(length, anchor, used);
  return (
    <ExplainerFrame isExample title={copy.context} summary={summary}>
      <PictureNote>{copy.contextLead(anchor)}</PictureNote>
      <p className={styles.paragraph}>
        {text.slice(0, start)}
        <mark className={styles.kept}>{used}</mark>
        {text.slice(start + used.length)}
      </p>
      <PictureNote>{copy.contextReading(length)}</PictureNote>
    </ExplainerFrame>
  );
}
