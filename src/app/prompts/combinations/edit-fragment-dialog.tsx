"use client";

import { useRef, useState, type RefObject } from "react";
import DialogSurface from "@/app/components/dialog-surface";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import { requestJson } from "@/lib/api-client";
import { promptSections } from "@/lib/prompt-vocabulary";
import type { PromptFragment } from "@/lib/prompt-reference-guidance";
import styles from "./save-selection-dialog.module.css";

export default function EditFragmentDialog({ fragment, initialSection = "约束", onClose, onSaved, returnFocusRef }: {
  fragment?: PromptFragment;
  initialSection?: string;
  onClose: () => void;
  onSaved: (fragment: PromptFragment) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const [name, setName] = useState(fragment?.name ?? "");
  const [text, setText] = useState(fragment?.text ?? "");
  const [section, setSection] = useState(fragment?.section ?? initialSection);
  const creating = !fragment;
  const custom = creating || fragment.id.startsWith("user:");
  const title = creating ? "新增常用片段" : "编辑常用片段";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  async function save() {
    if (saving.current) return;
    if (!name.trim() || !text.trim()) { setError("请填写片段名称和正文"); return; }
    saving.current = true; setPending(true); setError("");
    try {
      const saved = await requestJson<PromptFragment>("/api/prompt-fragments", {
        method: creating ? "POST" : "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: fragment?.id, revision: fragment?.revision, name, text, section }),
      }, { fallbackMessage: "常用片段保存失败，请重试" });
      onSaved(saved);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "常用片段保存失败，请重试"); }
    finally { saving.current = false; setPending(false); }
  }
  return <DialogSurface open onRequestClose={() => { if (!pending) onClose(); }} returnFocusRef={returnFocusRef} labelledBy="edit-fragment-title" describedBy="edit-fragment-description">
    <DialogHeader title={title} titleId="edit-fragment-title" descriptionId="edit-fragment-description" eyebrow={creating ? "NEW FRAGMENT" : "EDIT FRAGMENT"} description={creating ? "保存到常用片段，可按分类查找并反复加入组合。" : "保存后用于后续添加；已加入组合的片段保持原样。"} closeLabel={`关闭${title}`} pending={pending} onClose={onClose} />
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={pending}>
        <legend className={styles.srOnly}>编辑常用片段内容</legend>
        <label>片段名称<input required maxLength={80} value={name} onChange={event => setName(event.target.value)} /></label>
        {custom && <label>片段分类<select value={section} onChange={event => setSection(event.target.value)}>{promptSections.map(item => <option key={item} value={item}>{item}</option>)}</select></label>}
        <label>片段正文<textarea required rows={8} maxLength={12000} value={text} onChange={event => setText(event.target.value)} /></label>
      </fieldset>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <DialogActions><button type="button" disabled={pending} onClick={onClose}>取消</button><button type="submit" disabled={pending}>{pending ? "正在保存…" : creating ? "保存片段" : "保存修改"}</button></DialogActions>
    </form>
  </DialogSurface>;
}
