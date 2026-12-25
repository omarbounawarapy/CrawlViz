import styles from "./ExploreLevers.module.css";

/**
 * Exploring more of the web is set by four levers in four places. This names them
 * together so the Scoring cascade section does not read as the whole story.
 */
const EXPLORE_LEVERS = [
  {
    section: "Scoring cascade",
    label: "Low-score links kept for exploration",
    note: "More links the NLP score doubts reach the LLM, so more of the web is looked at.",
  },
  {
    section: "Priority",
    label: "Default priority strategy",
    note: "The Exploration card favours pages unlike those already seen.",
  },
  {
    section: "Priority",
    label: "NLP and LLM share of priority",
    note: "A larger NLP share lets the cheap score decide more of the queue order.",
  },
  {
    section: "Prompts",
    label: "Scoring focus wording",
    note: "The focus line in the prompt tells the LLM what to reward.",
  },
];

export interface ExploreLeversProps {
  /** Opens a section of the settings. */
  onOpen: (section: string) => void;
}

export default function ExploreLevers({ onOpen }: ExploreLeversProps) {
  return (
    <div className={styles.levers}>
      <p className={styles.lead}>Exploring more is set by four levers, each in its own section:</p>
      <ul className={styles.list}>
        {EXPLORE_LEVERS.map(({ section, label, note }) => (
          <li key={label}>
            <button
              type="button"
              className={styles.open}
              onClick={() => {
                onOpen(section);
              }}
            >
              {label}
            </button>{" "}
            ({section}). {note}
          </li>
        ))}
      </ul>
    </div>
  );
}
