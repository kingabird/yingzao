"use client";

import { useState, type RefObject } from "react";
import DialogSurface from "@/app/components/dialog-surface";
import { DialogHeader, DialogActions } from "@/app/components/dialog-chrome";
import SelectMenu from "@/app/components/select-menu";
import { composeTemplatePrompt, createTemplatePromptDraft, promptTemplates, templateAspectRatios, type TemplateValues } from "@/lib/prompt-templates";
import type { PromptInput } from "@/lib/prompts";
import styles from "./prompt-template-dialog.module.css";

export default function PromptTemplateDialog({ open, onClose, onApply, returnFocusRef }: {
  open: boolean;
  onClose: () => void;
  onApply: (draft: PromptInput) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const [templateId, setTemplateId] = useState("general");
  const [drafts, setDrafts] = useState<Record<string, TemplateValues>>({});
  const template = promptTemplates.find((item) => item.id === templateId) ?? promptTemplates[0];
  const values = drafts[template.id] ?? {};
  const preview = composeTemplatePrompt(template, values);
  function update(key: string, value: string) {
    setDrafts((current) => ({ ...current, [template.id]: { ...current[template.id], [key]: value } }));
  }

  return <DialogSurface open={open} onRequestClose={onClose} returnFocusRef={returnFocusRef} labelledBy="prompt-template-title" describedBy="prompt-template-description" size="wide">
    <DialogHeader closeLabel="关闭模板" onClose={onClose} eyebrow="IMAGE PROMPT TEMPLATES" title="从模板新建" titleId="prompt-template-title" descriptionId="prompt-template-description" description="选择结构，填写画面。带入编辑器后可继续修改，保存时才创建提示词。" />
    <div className={styles.templates} aria-label="生图模板">
      {promptTemplates.map((item) => <button key={item.id} aria-pressed={item.id === template.id} onClick={() => setTemplateId(item.id)} type="button"><strong>{item.name}</strong><span>{item.description}</span></button>)}
    </div>
    <form onSubmit={(event) => { event.preventDefault(); if (values.subject?.trim()) onApply(createTemplatePromptDraft(template, values)); }}>
      <div className={styles.body}>
        <div className={styles.fields}>
          <div className={styles.basics}>
            <label htmlFor="template-title">提示词标题<input id="template-title" maxLength={80} value={values.title ?? ""} onChange={(event) => update("title", event.target.value)} placeholder="可选，留空时取主体描述" /></label>
            <label>画幅比例<SelectMenu ariaLabel="模板画幅比例" value={values.aspectRatio ?? ""} onChange={(value) => update("aspectRatio", value)} options={templateAspectRatios.map((value) => ({ value, label: value || "暂不指定" }))} /></label>
          </div>
          {template.fields.map((field) => <label key={field.key} htmlFor={`template-${field.key}`}>
            {field.label}{field.required ? "（必填）" : ""}
            <textarea id={`template-${field.key}`} required={field.required} rows={field.key === "subject" ? 3 : 2} value={values[field.key] ?? ""} onChange={(event) => update(field.key, event.target.value)} placeholder={field.placeholder} />
            {field.key === "references" ? <small>此处只说明分工。带入后可选择动作参考；保存提示词后可上传参考图片。</small> : null}
          </label>)}
        </div>
        <section className={styles.preview} aria-labelledby="template-preview-title">
          <h3 id="template-preview-title">提示词预览</h3><p>只组合已填写内容，示例文字不会带入。</p>
          <pre>{preview || "填写左侧内容后，在这里查看完整提示词。"}</pre>
        </section>
      </div>
      <DialogActions note="切换模板保留各自填写内容"><button onClick={onClose} type="button">取消</button><button disabled={!values.subject?.trim()} type="submit">带入编辑器</button></DialogActions>
    </form>
  </DialogSurface>;
}
