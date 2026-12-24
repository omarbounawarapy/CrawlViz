import { Button, TextInput } from "../../shared/ui";
import { graphMessages as copy } from "./messages";
import styles from "./GraphControls.module.css";

export interface GraphFold {
  /** True while only the most important pages are drawn. */
  folded: boolean;
  shown: number;
  total: number;
  onToggle: () => void;
}

export interface GraphControlsProps {
  showCandidates: boolean;
  onToggleCandidates: (show: boolean) => void;
  candidateCount: number;
  search: string;
  onSearch: (text: string) => void;
  /** Absent for a graph small enough to draw whole. */
  fold?: GraphFold | null;
  /** Pages the search text matches. */
  matches: number;
  /** The id of the panel that describes the selected page. */
  annotation: string | null;
}

/** The bar over the graph: find a page, show skipped links, fold a large graph. */
export default function GraphControls({
  showCandidates,
  onToggleCandidates,
  candidateCount,
  search,
  onSearch,
  fold,
  matches,
  annotation,
}: GraphControlsProps) {
  return (
    <div className={styles.bar}>
      {/* The bar floats over the plate, so the box is named for assistive tech; the placeholder is an example. */}
      <div className={styles.find}>
        <TextInput
          type="search"
          aria-label={copy.find}
          placeholder={copy.findExample}
          value={search}
          onChange={(event) => {
            onSearch(event.target.value);
          }}
        />
      </div>
      <p role="status" className="sr-only">
        {search.trim() ? copy.matches(matches) : ""}
      </p>
      {candidateCount > 0 && (
        <label className={styles.choice}>
          <input
            type="checkbox"
            checked={showCandidates}
            onChange={(event) => {
              onToggleCandidates(event.target.checked);
            }}
          />
          {copy.showSkipped(candidateCount)}
        </label>
      )}
      {annotation && (
        <Button onClick={() => document.getElementById(annotation)?.focus()}>{copy.readAnnotation}</Button>
      )}
      {fold && (
        <span className={styles.fold}>
          {fold.folded ? copy.folded(fold.shown, fold.total) : copy.unfolded(fold.total)}
          <Button onClick={fold.onToggle}>{fold.folded ? copy.showAll : copy.fold}</Button>
        </span>
      )}
    </div>
  );
}
