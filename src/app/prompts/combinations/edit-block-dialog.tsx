"use client";

import { useState, type RefObject } from "react";
import DialogSurface from "@/app/components/dialog-surface";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import type { PromptBlock } from "@/lib/prompt-vocabulary";
import styles from "./save-selection-dialog.module.css";

export default function EditBlockDialog({ block, index, count, isNew, onClose, onApply, returnFocusRef }: {
  block: PromptBlock; index: number; count: number; isNew: boolean;
  onClose: () => void;
  onApply: (block: PromptBlock, position: number) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const [value, setValue] = useState(block);
  const [position, setPosition] = useState(index);
  const [error, setError] = useState("");
  return <DialogSurface open onRequestClose={onClose} returnFocusRef={returnFocusRef} labelledBy="edit-block-title" describedBy="edit-block-description">
    <DialogHeader title={isNew ? "添加组合片段" : "编辑组合片段"} titleId="edit-block-title" descriptionId="edit-block-description" eyebrow="COMBINATION FRAGMENT" description="仅修改当前组合中的副本，不影响常用片段或原组合。" closeLabel="关闭组合片段编辑" onClose={onClose} />
    <form className={styles.form} onSubmit={event => { event.preventDefault(); if (!value.text.trim()) { setError("请填写片段正文"); return; } onApply({ ...value, name: value.name.trim() || "自定义片段" }, position); }}>
      <fieldset>
        <legend className={styles.srOnly}>编辑组合片段内容</legend>
        <label>片段名称<input data-dialog-initial-focus maxLength={80} value={value.name} onChange={event => setValue({ ...value, name: event.target.value })} /></label>
        <label>片段正文<textarea required rows={7} maxLength={12000} value={value.text} onChange={event => { setValue({ ...value, text: event.target.value }); setError(""); }} /></label>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <details className={styles.blockSettings}><summary>更多设置</summary><div>
          <label>归属（可选）<input maxLength={80} value={value.target} placeholder="人物、产品、背景…" onChange={event => setValue({ ...value, target: event.target.value })} /></label>
          <div className={styles.tools}><span aria-live="polite">片段顺序 · {position + 1} / {count}</span><button type="button" disabled={position === 0} onClick={() => setPosition(position - 1)}>上移</button><button type="button" disabled={position === count - 1} onClick={() => setPosition(position + 1)}>下移</button></div>
        </div></details>
      </fieldset>
      <DialogActions><button type="button" onClick={onClose}>取消</button><button type="submit">{isNew ? "加入组合" : "应用修改"}</button></DialogActions>
    </form>
  </DialogSurface>;
}
