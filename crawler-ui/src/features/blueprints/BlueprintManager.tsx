import { failureText } from "../../shared/api";
import { Button, Status, TabPanel } from "../../shared/ui";
import { Page } from "../common";
import { BlueprintForm } from "./BlueprintForm";
import { BlueprintList } from "./BlueprintList";
import styles from "./BlueprintManager.module.css";
import { BlueprintReview } from "./BlueprintReview";
import { BlueprintStepper } from "./BlueprintStepper";
import { STEPS, stepOf, type StepId } from "./blueprintSteps";
import { DiscardDialog } from "./DiscardDialog";
import type { EditorDraft } from "./editorDraft";
import { EditorToolbar } from "./EditorToolbar";
import { ErrorSummary } from "./ErrorSummary";
import JsonEditor from "./JsonEditor";
import { pageMessages as copy } from "./messages";
import { saveRunHandover } from "./runHandover";
import { useBlueprintEditor, type BlueprintEditor } from "./useBlueprintEditor";

const PAGE_WIDTH = 720;
const TABS_ID = "bp-view";

function StepButtons({ step, onStep }: { step: StepId; onStep: (step: StepId) => void }) {
  const index = STEPS.findIndex(([id]) => id === step);
  const previous = STEPS[index - 1];
  const next = STEPS[index + 1];
  return (
    <div className={styles.moves}>
      <Button
        disabled={!previous}
        onClick={() => {
          if (previous) onStep(previous[0]);
        }}
      >
        {copy.back}
      </Button>
      {next && (
        <Button
          onClick={() => {
            onStep(next[0]);
          }}
        >
          {copy.next(next[1])}
        </Button>
      )}
    </div>
  );
}

interface EditorProps {
  editor: BlueprintEditor;
  draft: EditorDraft;
  onRun: (file: string) => void;
}

/** The open blueprint, one step of its form at a time, or as JSON. */
function Editor({ editor, draft, onRun }: EditorProps) {
  const { edit, problems } = editor;
  const { step, form, file } = draft;
  const goTo = (next: StepId) => {
    edit({ step: next });
  };
  const focusField = (id: string) => {
    const target = stepOf(id);
    if (draft.tab === "form" && target !== null) goTo(target);
    // The field may only exist once its step has rendered.
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: "center" });
      field?.focus();
    });
  };

  return (
    <div className={styles.editor}>
      <EditorToolbar tabsId={TABS_ID} editor={editor} draft={draft} />
      {problems.length > 0 && <ErrorSummary problems={problems} onFocusField={focusField} />}
      <TabPanel tabsId={TABS_ID} value={draft.tab}>
        {draft.tab === "json" ? (
          <JsonEditor
            value={draft.json}
            onChange={(json) => {
              edit({ json });
            }}
          />
        ) : (
          <>
            <BlueprintStepper step={step} problems={problems} onStep={goTo} />
            {step === "review" ? (
              <BlueprintReview
                form={form}
                isSaved={file !== null}
                dirty={editor.dirty}
                onDelete={editor.remove}
                onRun={() => {
                  if (file !== null) onRun(file);
                }}
              />
            ) : (
              <BlueprintForm
                step={step}
                form={form}
                errorFor={editor.errorFor}
                set={(patch) => {
                  edit({ form: { ...form, ...patch } });
                }}
              />
            )}
            <StepButtons step={step} onStep={goTo} />
          </>
        )}
      </TabPanel>
    </div>
  );
}

export interface BlueprintManagerProps {
  onNavigate: (section: "run") => void;
}

/** Pick a saved blueprint, edit it as a form or as JSON, and save, run or delete it. */
export default function BlueprintManager({ onNavigate }: BlueprintManagerProps) {
  const editor = useBlueprintEditor();
  const { draft, discarding, status, listError } = editor;
  return (
    <Page title={copy.title} lead={copy.lead} width={PAGE_WIDTH}>
      {listError && (
        <div role="alert" className={styles.failure}>
          <p>{copy.failed(failureText(listError))}</p>
          <Button onClick={editor.reloadList}>{copy.retry}</Button>
        </div>
      )}
      <BlueprintList
        templates={editor.templates}
        selected={draft?.file ?? null}
        onOpen={editor.open}
        onNew={editor.startNew}
      />
      {discarding && <DiscardDialog onDiscard={discarding.confirm} onKeep={discarding.cancel} />}
      {draft ? (
        <Editor
          editor={editor}
          draft={draft}
          onRun={(file) => {
            saveRunHandover(file);
            onNavigate("run");
          }}
        />
      ) : (
        <>
          {status && <Status ok={status.ok}>{status.text}</Status>}
          <p className={styles.choose}>{copy.choose}</p>
        </>
      )}
    </Page>
  );
}
