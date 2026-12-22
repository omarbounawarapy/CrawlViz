/**
 * Blueprints: pick a saved blueprint, edit it as a form or as raw JSON, save.
 *
 * A blueprint says where a crawl starts, what counts as relevant and when it
 * stops. The data model (constants, validation, form <-> blueprint
 * conversion) lives in blueprintModel.js, the editing state in useBlueprintEditor.js.
 */

import { getTheme } from "../../theme";
import { Page, Button, Status, TabPanel } from "../common";
import BlueprintForm from "./BlueprintForm";
import BlueprintList from "./BlueprintList";
import BlueprintReview from "./BlueprintReview";
import BlueprintStepper from "./BlueprintStepper";
import DiscardDialog from "./DiscardDialog";
import EditorToolbar from "./EditorToolbar";
import ErrorSummary from "./ErrorSummary";
import JsonEditor from "./JsonEditor";
import { formToBlueprint } from "./blueprintModel";
import { STEPS, stepOf } from "./blueprintSteps";
import useBlueprintEditor from "./useBlueprintEditor";

const { text, accent } = getTheme().colors;

const RUN_PRESELECT_KEY = "crawlviz.run.blueprint";

export default function BlueprintManager({ onNavigate }) {
  const editor = useBlueprintEditor();
  const { templates, listError, reloadList, selected, mode, tab, status, errors, errorFor, form, setForm } = editor;
  const { editorText, setEditorText, dirty, pending, setPending, guarded, openTemplate, startNew, remove } = editor;
  const { step, setStep } = editor;

  const runThis = () => {
    try {
      sessionStorage.setItem(RUN_PRESELECT_KEY, selected);
    } catch {
      /* storage unavailable: Run opens on its default */
    }
    onNavigate?.("run");
  };

  const focusField = (id) => {
    const target = stepOf(id);
    if (tab === "form" && target && target !== step) setStep(target);
    // The field may only exist once its step has rendered.
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.focus();
    });
  };

  const discard = () => {
    setPending(null);
    pending();
  };

  const stepIndex = STEPS.findIndex(([id]) => id === step);

  return (
    <Page
      title="Blueprints"
      lead="A blueprint says where a crawl starts, what counts as relevant, and when it stops."
      width={720}
    >
      {listError && (
        <div role="alert" style={{ maxWidth: "60ch", marginBottom: 20 }}>
          <p style={{ fontSize: 14, color: accent.red, marginBottom: 12 }}>
            Could not load blueprints: {listError.message}. Start the backend with make dev-backend, then try again.
          </p>
          <Button onClick={reloadList}>Try again</Button>
        </div>
      )}

      <BlueprintList
        templates={templates}
        selected={selected}
        failed={Boolean(listError)}
        onOpen={(name) => guarded(() => openTemplate(name))}
        onNew={() => guarded(startNew)}
      />

      {pending && <DiscardDialog onDiscard={discard} onKeep={() => setPending(null)} />}

      {mode === "idle" && !pending && (
        <>
          {status && <Status ok={status.ok}>{status.msg}</Status>}
          <p style={{ fontSize: 14, color: text.muted }}>Choose a blueprint to edit it, or create a new one.</p>
        </>
      )}

      {mode !== "idle" && (
        <>
          <EditorToolbar editor={editor} />

          {errors.length > 0 && <ErrorSummary errors={errors} onFocusField={focusField} />}

          <TabPanel tabsId="bp-view" value={tab}>
            {tab === "form" ? (
              <>
                <BlueprintStepper step={step} errors={errors} onStep={setStep} />
                {step === "review" ? (
                  <BlueprintReview
                    blueprint={formToBlueprint(form)}
                    isSaved={mode === "edit"}
                    dirty={dirty}
                    onRun={runThis}
                    onDelete={remove}
                  />
                ) : (
                  <BlueprintForm form={form} setForm={setForm} errorFor={errorFor} step={step} />
                )}
                <div style={{ display: "flex", justifyContent: "space-between", marginTop: 28 }}>
                  <Button onClick={() => setStep(STEPS[stepIndex - 1][0])} disabled={stepIndex === 0}>
                    Back
                  </Button>
                  <Button onClick={() => setStep(STEPS[stepIndex + 1][0])} disabled={stepIndex === STEPS.length - 1}>
                    Next: {STEPS[Math.min(stepIndex + 1, STEPS.length - 1)][1]}
                  </Button>
                </div>
              </>
            ) : (
              <JsonEditor value={editorText} onChange={setEditorText} />
            )}
          </TabPanel>
          <div style={{ height: 48 }} />
        </>
      )}
    </Page>
  );
}
