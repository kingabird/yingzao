"use client";

import { useRef, useState, type RefObject } from "react";
import DialogSurface from "@/app/components/dialog-surface";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import { requestJson } from "@/lib/api-client";
import { selectionFragment, selectionWarnings } from "@/lib/prompt-composer";
import { togglePromptOption, type PromptCombination, type PromptSelections } from "@/lib/prompt-vocabulary";
import { vocabularyViews } from "@/lib/prompt-vocabulary-display";
import { referenceImageReminder, requiresReferenceImages } from "@/lib/prompt-reference-guidance";
import styles from "./save-selection-dialog.module.css";

export default function SaveSelectionDialog({ selections, onClose, onSaved, returnFocusRef }: {
  selections: PromptSelections;
  onClose: () => void;
  onSaved: (item: PromptCombination) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const [picked, setPicked] = useState(selections);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [nameError, setNameError] = useState("");
  const saving = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const fragment = selectionFragment(name, picked);
  const count = Object.values(fragment.selections).reduce((sum, ids) => sum + ids.length, 0);
  const groups = vocabularyViews.map(group => ({ ...group, options: group.options.filter(option => selections[group.id]?.includes(option.id)) })).filter(group => group.options.length);
  const warnings = selectionWarnings(fragment.selections);

  async function save() {
    if (saving.current) return;
    if (!name.trim()) { setNameError("请填写片段名称"); nameRef.current?.focus(); return; }
    if (!fragment.text || fragment.text.length > 12000) return;
    saving.current = true; setPending(true); setError("");
    try {
      const saved = await requestJson<PromptCombination>("/api/prompt-combinations", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(fragment),
      }, { fallbackMessage: "片段保存失败，请重试" });
      onSaved(saved);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "片段保存失败，请重试"); }
    finally { saving.current = false; setPending(false); }
  }

  return <DialogSurface open size="wide" onRequestClose={() => { if (!pending) onClose(); }} returnFocusRef={returnFocusRef} labelledBy="save-selection-title" describedBy="save-selection-description">
    <DialogHeader title="选词保存为片段" titleId="save-selection-title" descriptionId="save-selection-description" eyebrow="SAVE SELECTED WORDS" description="选择要保留的词条，保存到“我的组合”后可作为片段反复加入。自定义补充和已有片段不会包含在内。" closeLabel="关闭保存片段" pending={pending} onClose={onClose} />
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={pending}>
        <legend className={styles.srOnly}>选择片段内容</legend>
        <label>片段名称<input ref={nameRef} value={name} maxLength={80} aria-invalid={!!nameError} aria-describedby={nameError ? "fragment-name-error" : undefined} placeholder="例如：自然日常妆、柔和窗光" onChange={event => { setName(event.target.value); setNameError(""); setError(""); }} /></label>
        {nameError && <p role="alert" id="fragment-name-error" className={styles.error}>{nameError}</p>}
        <div className={styles.tools}><span>已选 {count} 个词条</span><button type="button" onClick={() => setPicked(selections)}>全选</button><button type="button" disabled={!count} onClick={() => setPicked({})}>清空选择</button></div>
        <div className={styles.groups}>{groups.map(group => <div className={styles.group} key={group.key}><h3>{group.label}</h3><div>{group.options.map(option => <button type="button" key={option.id} aria-label={`片段词条：${group.label} · ${option.label}`} aria-pressed={picked[group.id]?.includes(option.id) ?? false} title={option.text} onClick={() => setPicked(current => togglePromptOption(current, group.id, option.id))}>{option.label}</button>)}</div></div>)}</div>
        {!!warnings.length && <details className={styles.warnings}><summary>选词提醒 · {warnings.length} 项（不限制保存）</summary>{warnings.map(warning => <p key={warning}>{warning}</p>)}</details>}
        <label>片段预览<textarea readOnly rows={4} value={fragment.text} placeholder="至少保留一个词条" /></label>
        {requiresReferenceImages(fragment.selections) && <p className={styles.referenceHint} role="note" aria-label="参考图提示">{referenceImageReminder}</p>}
        {fragment.text.length > 12000 && <p role="alert" className={styles.error}>片段超过 12000 字，请减少词条。</p>}
      </fieldset>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <DialogActions note="保存后保留当前组合的编辑状态"><button type="button" disabled={pending} onClick={onClose}>取消</button><button type="submit" disabled={pending || !count || fragment.text.length > 12000}>{pending ? "正在保存…" : "保存片段"}</button></DialogActions>
    </form>
  </DialogSurface>;
}
