"use client";

import { useRef, useState } from "react";
import PromptTemplateDialog from "./prompt-template-dialog";
import PromptDetailDialogs from "./prompt-detail-dialogs";
import PromptDetailHeader from "./prompt-detail-header";
import PromptEditorPanel from "./prompt-editor-panel";
import PromptPreviewPanel from "./prompt-preview-panel";
import { usePromptDetail } from "./use-prompt-detail";
import type { PosePromptSeed } from "@/lib/prompt-client-state";

export default function PromptDetailClient({ promptId, captureId, combinationId, combinationDraftId, poseSeed, startWithTemplate = false }: { promptId?: string; captureId?: string; combinationId?: string; combinationDraftId?: string; poseSeed?: PosePromptSeed; startWithTemplate?: boolean }) {
  const controller = usePromptDetail({ promptId, captureId, combinationId, combinationDraftId, poseSeed });
  const editor = controller.editor;
  const [templateOpen, setTemplateOpen] = useState(startWithTemplate && !promptId && !captureId);
  const templateTriggerRef = useRef<HTMLButtonElement>(null);
  const canUseTemplate = !promptId && !captureId && !combinationId && !combinationDraftId && !editor.selected && editor.draft.mediaType === "image" && !editor.draft.positive?.trim() && !editor.draft.positiveZh?.trim();

  return (
    <main className="prompts-page">
      <PromptDetailHeader controller={controller.header} />
      {canUseTemplate ? <div className="prompt-template-entry"><button onClick={() => setTemplateOpen(true)} ref={templateTriggerRef} type="button">从模板新建</button><span>填写主体、场景和光线，组合成可编辑的提示词</span></div> : null}
      <div className="detail-layout">
        <PromptPreviewPanel controller={controller.preview} />
        <PromptEditorPanel controller={controller.editor} />
      </div>
      <PromptDetailDialogs controller={controller.dialogs} />
      <PromptTemplateDialog open={templateOpen} onClose={() => setTemplateOpen(false)} returnFocusRef={templateTriggerRef} onApply={(draft) => {
        editor.setDraft((current) => ({ ...current, title: draft.title, category: draft.category, positive: draft.positive, parameters: { ...current.parameters, ...draft.parameters } }));
        editor.setPromptLanguage("source");
        setTemplateOpen(false);
        // The template trigger disappears after applying. Focus the editable result instead.
        requestAnimationFrame(() => document.getElementById("positive-prompt")?.focus());
      }} />
    </main>
  );
}
