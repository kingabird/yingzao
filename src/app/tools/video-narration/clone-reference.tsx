"use client";

import { useRef, useState } from "react";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import uploadStyles from "@/app/components/multi-image-dropzone.module.css";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import type { CloneReferenceSummary, SavedCloneReference } from "@/lib/video-narration";
import styles from "./workspace.module.css";

export type CloneReference = { id: string; file: File; text: string };
export function cloneReferenceFromSaved(saved: SavedCloneReference): CloneReference {
  const bytes = Uint8Array.from(atob(saved.audio), (char) => char.charCodeAt(0));
  return { id: saved.id, file: new File([bytes], saved.name, { type: "audio/wav" }), text: saved.text };
}

export default function CloneReferenceInput({ value, references, onChange, onBusyChange, disabled }: { value?: CloneReference; references: CloneReferenceSummary[]; onChange: (value: CloneReference, saved?: CloneReferenceSummary) => void; onBusyChange: (busy: boolean) => void; disabled: boolean }) {
  const [saving, setSaving] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState("");
  const [dragging, setDragging] = useState(false);
  const saveLock = useRef(false);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  function choose(candidate?: File) {
    if (!candidate || saveLock.current) return;
    if (!candidate.name.toLowerCase().endsWith(".wav") || candidate.size > 12 * 1024 * 1024 || candidate.size === 0) { setError("请选择不超过 12 MB 的 WAV 音频"); return; }
    setFile(candidate); setText(""); setError("");
  }
  async function save() {
    if (!file || !text.trim() || saveLock.current) return;
    if (file === value?.file && text.trim() === value.text) { setOpen(false); return; }
    saveLock.current = true; setSaving(true); setError("");
    try {
      const form = new FormData(); form.set("reference", file); form.set("referenceText", text.trim());
      const response = await fetch("/api/tools/video-narration/reference", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "保存失败，请重试");
      onChange({ id: result.id, file, text: text.trim() }, result); setOpen(false);
    } catch (cause) { setError((cause as Error).message); }
    finally { saveLock.current = false; setSaving(false); }
  }
  async function selectReference(id: string) {
    if (disabled || saveLock.current || id === value?.id) return;
    saveLock.current = true; setSelecting(true); onBusyChange(true); setSelectionError("");
    try {
      const response = await fetch("/api/tools/video-narration/reference", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "音色切换失败，请重试");
      onChange(cloneReferenceFromSaved(result.reference));
    } catch (cause) { setSelectionError((cause as Error).message); }
    finally { saveLock.current = false; setSelecting(false); onBusyChange(false); }
  }
  const options = references.map((item, index) => ({ value: item.id, label: item.name + (references.some((other) => other.id !== item.id && other.name === item.name) ? `（${references.length - index}）` : "") }));
  return <div className={styles.fieldContent}>
    <div className={styles.referenceControls}>
      <SelectMenu ariaLabel="已上传音色" value={value?.id || ""} options={options} disabled={disabled || selecting || !references.length} onChange={(id) => void selectReference(id)} />
      <button ref={trigger} type="button" className={styles.secondary} disabled={disabled || selecting} onClick={() => { setFile(value?.file); setText(value?.text || ""); setError(""); setSelectionError(""); setOpen(true); }}>{value ? "参考设置" : "添加参考音频"}</button>
    </div>
    <p className={styles.hint} role="status">{selecting ? "正在切换音色…" : value ? `已保存 ${references.length} 个音色，当前选择下次自动使用。` : "上传 3–30 秒单人语音，保存后可在此选择。"}</p>
    {selectionError && <p className={styles.error} role="alert">{selectionError}</p>}
    <DialogSurface open={open} onRequestClose={() => { if (!saveLock.current) setOpen(false); }} returnFocusRef={trigger} labelledBy="clone-reference-title" describedBy="clone-reference-description">
      <DialogHeader title="参考音频与原文" titleId="clone-reference-title" descriptionId="clone-reference-description" eyebrow="VOICE REFERENCE" description="新音色保存后会保留已有音色，可通过下拉框随时切换。" closeLabel="关闭参考音频设置" pending={saving} onClose={() => setOpen(false)} />
      <input ref={picker} type="file" accept=".wav,audio/wav,audio/x-wav" aria-label="参考音频文件" hidden onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ""; }} />
      <button type="button" className={uploadStyles.dropzone} data-dragging={dragging} aria-disabled={saving} disabled={saving} onClick={() => picker.current?.click()} onDragOver={(event) => { event.preventDefault(); if (!saving) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (saving) return; if (event.dataTransfer.files.length !== 1) setError("请一次选择一个参考音频"); else choose(event.dataTransfer.files[0]); }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5" /></svg>
        <strong>点击选择或拖入 WAV 音频</strong>
        <span>清晰单人语音 · 3–30 秒 · PCM WAV · 最大 12 MB</span>
      </button>
      {file && <ul className={uploadStyles.files}><li><span><strong title={file.name}>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small></span><button type="button" aria-label="移除参考音频" disabled={saving} onClick={() => { setFile(undefined); setText(""); }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg></button></li></ul>}
      <div className={styles.referenceField}>
        <label htmlFor="clone-reference-text">参考音频原文</label>
        <textarea id="clone-reference-text" maxLength={3000} rows={4} disabled={saving} value={text} onChange={(event) => setText(event.target.value)} aria-describedby="clone-reference-help" placeholder="准确填写参考录音里说的话。" />
        <p id="clone-reference-help">填写录音原文，要生成的新口播放在页面文稿中。</p>
      </div>
      {error && <p className={uploadStyles.error} role="alert">{error}</p>}
      <DialogActions><button type="button" disabled={saving} onClick={() => setOpen(false)}>取消</button><button type="button" disabled={saving || !file || !text.trim()} onClick={() => void save()}>{saving ? "正在保存…" : "保存并设为默认"}</button></DialogActions>
    </DialogSurface>
  </div>;
}
