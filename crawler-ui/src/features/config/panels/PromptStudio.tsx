import { useState } from "react";
import { Button, TabPanel, Tabs } from "../../../shared/ui";
import type { PromptPreview } from "../api";
import type { PromptSettings } from "../crawlSettings";
import { estimateTokens, STRATEGY_HELP } from "../promptModel";
import { PromptEditor } from "./PromptEditor";
import { promptMessages as copy } from "./promptMessages";
import styles from "./PromptStudio.module.css";
import text from "./PromptText.module.css";
import { usePromptPreview } from "./usePromptPreview";

const FOCUS_TABS = "prompt-focus";

const focusName = (strategy: string) => strategy.replace(/_/g, " ").toLowerCase();

/** The parts a person cannot change, each with the reason. */
function FixedParts({ blocks }: Pick<PromptPreview, "blocks">) {
  return (
    <ul className={styles.fixed}>
      {blocks
        .filter(({ kind }) => kind !== "editable")
        .map(({ id, title, kind, note }) => (
          <li key={id}>
            <strong className={styles.name}>{title}</strong>
            {kind === "locked" ? <span className={styles.quiet}>{copy.locked}</span> : null}: {note}
          </li>
        ))}
    </ul>
  );
}

/** The whole prompt, part by part, behind a button. */
function FullPrompt({ preview }: { preview: PromptPreview | null }) {
  const [isShown, setIsShown] = useState(false);
  return (
    <div className={styles.part}>
      <Button
        variant="quiet"
        aria-expanded={isShown}
        onClick={() => {
          setIsShown(!isShown);
        }}
      >
        {copy.full(isShown)}
      </Button>{" "}
      {preview ? <span className={styles.quiet}>{copy.fullSize(estimateTokens(preview.prompt))}</span> : null}
      {isShown && preview ? (
        <div role="region" aria-label={copy.fullPreview} className={styles.full}>
          {preview.blocks.map((block) => (
            <pre key={block.id} data-fixed={block.kind !== "editable" || undefined} className={text.text}>
              {block.text}
            </pre>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface PromptStudioProps {
  /** The draft's prompts, and the built-in ones. */
  prompts: PromptSettings;
  defaults: PromptSettings;
  onChange: (path: string, value: unknown) => void;
}

/**
 * The scoring prompt as the model receives it: the parts that can be edited, the fixed ones with
 * the reason, and the whole prompt as the backend puts it together.
 */
export default function PromptStudio({ prompts, defaults, onChange }: PromptStudioProps) {
  const strategies = Object.keys(prompts.strategy_contexts);
  const [strategy, setStrategy] = useState(strategies[0] ?? "");
  const { preview, problem } = usePromptPreview(prompts, strategy);
  return (
    <div className={styles.studio}>
      <PromptEditor
        title={copy.system}
        note={copy.systemNote}
        value={prompts.scoring_system}
        builtin={defaults.scoring_system}
        onChange={(wording) => {
          onChange("prompts.scoring_system", wording);
        }}
      />
      <div className={styles.part}>
        <h3 className={styles.title}>{copy.focuses}</h3>
        <p className={styles.about}>{copy.focusesNote}</p>
        <Tabs
          id={FOCUS_TABS}
          label={copy.focusTabs}
          value={strategy}
          onChange={setStrategy}
          options={strategies.map((name) => [name, focusName(name)] as const)}
        />
        <TabPanel tabsId={FOCUS_TABS} value={strategy}>
          <PromptEditor
            title={copy.focus(focusName(strategy))}
            note={STRATEGY_HELP[strategy] ?? copy.focusNote}
            value={prompts.strategy_contexts[strategy] ?? ""}
            builtin={defaults.strategy_contexts[strategy] ?? ""}
            onChange={(wording) => {
              onChange("prompts.strategy_contexts", { ...prompts.strategy_contexts, [strategy]: wording });
            }}
          />
        </TabPanel>
      </div>
      <PromptEditor
        title={copy.rules}
        note={copy.rulesNote}
        value={prompts.scoring_rules}
        builtin={defaults.scoring_rules}
        onChange={(wording) => {
          onChange("prompts.scoring_rules", wording);
        }}
      />
      <div className={styles.part}>
        <h3 className={styles.title}>{copy.fixed}</h3>
        {problem ? (
          <p role="alert" className={styles.problem}>
            {copy.failed(problem)}
          </p>
        ) : null}
        {preview ? <FixedParts blocks={preview.blocks} /> : null}
      </div>
      <FullPrompt preview={preview} />
    </div>
  );
}
