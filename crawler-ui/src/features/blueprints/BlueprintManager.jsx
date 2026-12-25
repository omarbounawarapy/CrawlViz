/**
 * Blueprints: pick a saved blueprint, edit it as a form or as raw JSON, save.
 *
 * A blueprint says where a crawl starts, what counts as relevant and when it
 * stops. The data model (constants, validation, form <-> blueprint
 * conversion) lives in blueprintForm.ts, the editing state in useBlueprintEditor.ts.
 */

import { getTheme } from "../../theme";
import { Page } from "../common";
import { Button, Status, TabPanel } from "../../shared/ui";
import BlueprintForm from "./BlueprintForm";
import BlueprintList from "./BlueprintList";
import BlueprintReview from "./BlueprintReview";
import BlueprintStepper from "./BlueprintStepper";
import DiscardDialog from "./DiscardDialog";
import EditorToolbar from "./EditorToolbar";
import ErrorSummary from "./ErrorSummary";
import JsonEditor from "./JsonEditor";
import { formToBlueprint } from "./blueprintForm";
import { STEPS, stepOf } from "./blueprintSteps";
import { saveRunHandover } from "./runHandover";
import { useBlueprintEditor } from "./useBlueprintEditor";

const { text, accent } = getTheme().colors;

export default function BlueprintManager({ onNavigate }) {
  const editor = useBlueprintEditor();
  const { templates, listError, reloadList, draft, edit, dirty, status, problems, errorFor, discarding } = editor;
  const step = draft?.step;
  const setStep = (next) => edit({ step: next });

  const runThis = () => {
    saveRunHandover(draft.file);
    onNavigate?.("run");
  };

  const focusField = (id) => {
    const target = stepOf(id);
    if (draft.tab === "form" && target && target !== step) setStep(target);
    // The field may only exist once its step has rendered.
    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      el.focus();
    });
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
        selected={draft?.file ?? null}
        failed={Boolean(listError)}
        onOpen={editor.open}
        onNew={editor.startNew}
      />

      {discarding && <DiscardDialog onDiscard={discarding.confirm} onKeep={discarding.cancel} />}

      {!draft && (
        <>
          {status && <Status ok={status.ok}>{status.text}</Status>}
          <p style={{ fontSize: 14, color: text.muted }}>Choose a blueprint to edit it, or create a new one.</p>
        </>
      )}

      {draft && (
        <>
          <EditorToolbar editor={editor} />

          {problems.length > 0 && <ErrorSummary errors={problems} onFocusField={focusField} />}

          <TabPanel tabsId="bp-view" value={draft.tab}>
            {draft.tab === "form" ? (
              <>
                <BlueprintStepper step={step} errors={problems} onStep={setStep} />
                {step === "review" ? (
                  <BlueprintReview
                    blueprint={formToBlueprint(draft.form)}
                    isSaved={draft.file !== null}
                    dirty={dirty}
                    onRun={runThis}
                    onDelete={editor.remove}
                  />
                ) : (
                  <BlueprintForm
                    form={draft.form}
                    set={(patch) => edit({ form: { ...draft.form, ...patch } })}
                    errorFor={errorFor}
                    step={step}
                  />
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
              <JsonEditor value={draft.json} onChange={(json) => edit({ json })} />
            )}
          </TabPanel>
          <div style={{ height: 48 }} />
        </>
      )}
    </Page>
  );
}
