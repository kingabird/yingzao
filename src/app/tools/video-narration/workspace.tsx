"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import SelectMenu from "@/app/components/select-menu";
import CloneReferenceInput, { cloneReferenceFromSaved, type CloneReference } from "./clone-reference";
import NarrationRecord from "./narration-record";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import type { CloneReferenceSummary, SavedCloneReference, NarrationJob, NarrationProfile } from "@/lib/video-narration";
import styles from "./workspace.module.css";

const api = "/api/tools/video-narration";
const modes = [{ value: "full_track", label: "全文配音" }, { value: "scenes", label: "分镜配音" }];
type Service = { available: boolean; profiles: NarrationProfile[]; jobs: NarrationJob[]; error?: string };
type Draft = { text: string; mode: string; profile: string; speaker?: string; instruction?: string };
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "请求失败，请稍后重试");
  return data;
}

export default function NarrationWorkspace() {
  const [service, setService] = useState<Service>();
  const [text, setText] = useState("");
  const [mode, setMode] = useState("full_track");
  const [profileName, setProfileName] = useState("");
  const [speaker, setSpeaker] = useState<string>();
  const [instruction, setInstruction] = useState<string>();
  const [referenceLoading, setReferenceLoading] = useState(true);
  const [referencePending, setReferencePending] = useState(false);
  const [reference, setReference] = useState<CloneReference>();
  const [references, setReferences] = useState<CloneReferenceSummary[]>([]);
  const [jobs, setJobs] = useState<NarrationJob[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NarrationJob>();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const deleteLock = useRef(false);
  const deleteReturnFocus = useRef<HTMLElement | null>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const submitLock = useRef(false);
  const profile = service?.profiles.find((item) => item.name === profileName) ?? service?.profiles[0];
  const availableSpeakers = profile?.speakers ?? (profile ? [profile.speaker] : []);
  const currentDraft = !profileName || profileName === profile?.name;
  const preferredSpeaker = (currentDraft ? speaker : undefined) ?? profile?.speaker ?? "";
  const selectedSpeaker = availableSpeakers.find((value) => value.toLowerCase() === preferredSpeaker.toLowerCase()) ?? availableSpeakers[0] ?? "";
  const selectedInstruction = (currentDraft ? instruction : undefined) ?? profile?.instruction ?? "";
  const isClone = profile?.model === "base";
  const supportsInstruction = profile?.model === "1.7b";
  const active = jobs.find((job) => job.status === "queued" || job.status === "running");
  const activeId = active?.id;

  async function refresh() {
    setChecking(true);
    try { const data = await request<Service>(api); setService(data); setJobs(data.jobs); setError(""); }
    catch (cause) { setError((cause as Error).message); }
    finally { setChecking(false); }
  }

  useEffect(() => {
    const controller = new AbortController();
    request<Service>(api, { signal: controller.signal }).then((data) => { setService(data); setJobs(data.jobs); }).catch((cause) => { if (!controller.signal.aborted) setError(cause.message); });
    request<{ reference: SavedCloneReference | null; references: CloneReferenceSummary[] }>(`${api}/reference`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setReferences(data.references || []);
      if (data.reference) setReference(cloneReferenceFromSaved(data.reference));
    }).catch((cause) => { if (!controller.signal.aborted) setError(`已保存音色载入失败：${cause.message}`); }).finally(() => { if (!controller.signal.aborted) setReferenceLoading(false); });
    const restore = window.setTimeout(() => {
      try {
        const draft = JSON.parse(window.localStorage.getItem("yingzao:narration-draft:v1") || "null");
        if (draft && typeof draft.text === "string") {
          setText(draft.text); setMode(draft.mode === "scenes" ? "scenes" : "full_track"); setProfileName(typeof draft.profile === "string" ? draft.profile : "");
          setSpeaker(typeof draft.speaker === "string" ? draft.speaker : undefined);
          setInstruction(typeof draft.instruction === "string" ? draft.instruction : undefined);
        }
      } catch { /* Storage may be unavailable. */ }
    }, 0);
    return () => { controller.abort(); window.clearTimeout(restore); };
  }, []);

  useEffect(() => {
    if (!activeId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const { job } = await request<{ job: NarrationJob }>(`${api}/${activeId}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setJobs((current) => current.map((item) => item.id === job.id ? job : item));
        setError("");
        if (job.status === "queued" || job.status === "running") timer = setTimeout(poll, 2000);
      } catch (cause) {
        if (!controller.signal.aborted) { setError(`状态更新失败，正在重试：${(cause as Error).message}`); timer = setTimeout(poll, 5000); }
      }
    }
    timer = setTimeout(poll, 1000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activeId]);

  function saveDraft(changes: Partial<Draft>) {
    try { window.localStorage.setItem("yingzao:narration-draft:v1", JSON.stringify({ text, mode, profile: profileName, speaker, instruction, ...changes })); } catch { /* Keep the in-memory draft. */ }
  }

  async function generate(event: React.FormEvent) {
    event.preventDefault();
    if (submitLock.current || !profile || (isClone && (referenceLoading || referencePending))) return;
    submitLock.current = true; setSubmitting(true); setError("");
    try {
      let options: RequestInit;
      if (isClone) {
        if (!reference) throw new Error("请添加参考音频和对应原文");
        const form = new FormData();
        form.set("text", text); form.set("mode", mode); form.set("profile", profile.name);
        form.set("reference", reference.file); form.set("referenceText", reference.text);
        options = { method: "POST", body: form };
      } else {
        options = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, mode, profile: profile.name, speaker: selectedSpeaker, instruction: supportsInstruction ? selectedInstruction : undefined }) };
      }
      const { job } = await request<{ job: NarrationJob }>(api, options);
      setJobs((current) => [job, ...current]);
    } catch (cause) { setError((cause as Error).message); }
    finally { submitLock.current = false; setSubmitting(false); }
  }

  async function removeRecord() {
    if (!deleteTarget || deleteLock.current) return;
    deleteLock.current = true; setDeleting(true); setDeleteError("");
    try {
      await request(`${api}/${deleteTarget.id}`, { method: "DELETE" });
      deleteReturnFocus.current = refreshButton.current;
      setJobs((current) => current.filter((job) => job.id !== deleteTarget.id));
      setDeleteTarget(undefined);
    } catch (cause) { setDeleteError((cause as Error).message); }
    finally { deleteLock.current = false; setDeleting(false); }
  }

  return <main className={styles.page}>
    <Link className={styles.back} href="/tools">← AI 工具</Link>
    <header className={styles.header}><p className="eyebrow">QWEN · VIDEO NARRATION</p><h1>文字转语音</h1><p>全文连续配音，或按分镜生成独立音轨。</p></header>
    <div className={styles.layout}>
      <form className={`${styles.panel} ${styles.editor}`} onSubmit={generate}>
        <div className={styles.formRow}>
          <span className={styles.rowLabel}>配音模式</span>
          <SelectMenu ariaLabel="配音模式" options={modes} value={mode} onChange={(value) => { setMode(value); saveDraft({ mode: value }); }} />
        </div>
        <div className={styles.formRow}>
          <span className={styles.rowLabel}>配音预设</span>
          <div className={`${styles.presetControls} ${isClone ? styles.presetOnly : styles.presetWithVoice}`}>
            <SelectMenu ariaLabel="配音预设" options={service?.profiles.map((item) => ({ value: item.name, label: item.label || item.name })) || []} value={profile?.name || ""} disabled={!service?.available} onChange={(value) => { setProfileName(value); setSpeaker(undefined); setInstruction(undefined); saveDraft({ profile: value, speaker: undefined, instruction: undefined }); }} />
            {!isClone && <>
              <SelectMenu ariaLabel="音色" disabled={!service?.available} value={selectedSpeaker} options={availableSpeakers.map((value) => ({ value, label: value + (value.toLowerCase() === profile?.speaker.toLowerCase() ? "（预设）" : "") }))} onChange={(value) => { setSpeaker(value); saveDraft({ speaker: value }); }} />
              <button type="button" className={styles.secondary} disabled={!profile} onClick={() => { setSpeaker(undefined); setInstruction(undefined); saveDraft({ speaker: undefined, instruction: undefined }); }}>恢复预设</button>
            </>}
          </div>
        </div>
        {isClone && <div className={styles.formRow}>
          <span className={styles.rowLabel}>克隆音色</span>
          <CloneReferenceInput value={reference} references={references} onBusyChange={setReferencePending} onChange={(next, saved) => { setReference(next); if (saved) setReferences((current) => [saved, ...current.filter((item) => item.id !== saved.id)]); }} disabled={submitting || referenceLoading} />
        </div>}
        {!isClone && <>
          <div className={styles.formRow}>
            <label htmlFor="narration-instruction" className={styles.rowLabel}>语气</label>
            <div className={styles.fieldContent}>
              <textarea id="narration-instruction" className={styles.toneInput} value={supportsInstruction ? selectedInstruction : ""} disabled={!service?.available || !supportsInstruction} maxLength={1000} aria-describedby="narration-instruction-help" placeholder="例如：温柔自然，语速稍慢，像和朋友聊天。" onChange={(event) => { setInstruction(event.target.value); saveDraft({ instruction: event.target.value }); }} />
              <p id="narration-instruction-help" className={styles.hint}>{profile && !supportsInstruction ? "0.6B 不支持语气指令，请选择 1.7B 预设。" : "描述情绪、语速和表达方式，留空则自然朗读。"}</p>
            </div>
          </div>
        </>}
        <div className={`${styles.formRow} ${styles.manuscript}`}>
          <label htmlFor="narration-text" className={styles.rowLabel}>{mode === "scenes" ? "分镜文稿" : "口播正文"}</label>
          <div className={styles.fieldContent}>
            <textarea id="narration-text" aria-describedby="narration-help" required maxLength={12000} value={text} placeholder={mode === "scenes" ? "### 镜头 1\n第一段口播。\n\n### 镜头 2\n第二段口播。" : "在这里写下你的口播文稿……"} onChange={(event) => { setText(event.target.value); saveDraft({ text: event.target.value }); }} />
            <div className={styles.manuscriptMeta}><p className={styles.hint} id="narration-help">{mode === "scenes" ? "用「### 镜头 1」分段，标题下填写口播。" : "只填写口播内容，无需画面说明或镜头标题。"}</p><span>{text.length.toLocaleString()} / 12,000 字</span></div>
          </div>
        </div>
        <div className={`${styles.actions} ${styles.generateActions}`}><p className={styles.footnote}>音频保留在生成记录，可试听与下载。</p><button type="submit" disabled={!service?.available || !text.trim() || profile?.available === false || (isClone && (!reference || referenceLoading || referencePending)) || submitting || !!active}>{submitting ? "正在提交…" : active ? "配音生成中…" : "生成配音"}</button></div>
        {profile?.available === false && <p className={styles.error} role="alert">{profile.error}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </form>
      <aside className={`${styles.panel} ${styles.records}`} aria-label="生成记录">
        <div className={styles.sectionHead}><h2>生成记录 <span className={styles.recordCount}>{jobs.length}</span></h2><button ref={refreshButton} type="button" className={styles.refreshButton} onClick={refresh} disabled={checking} aria-label={checking ? "正在刷新记录" : "刷新记录"} title="刷新记录与服务状态"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1" /></svg></button></div>
        <p className={styles.serviceStatus} data-ready={service?.available} role="status">{!service ? "正在检查 Qwen…" : service.available ? "Qwen 已就绪" : service.error}</p>
        {service && !jobs.length && <p className={styles.hint}>{service.available ? "还没有音轨。填写文稿后，点击“生成配音”开始试听。" : "还没有配音记录。"}</p>}
        <div className={styles.jobs}>{jobs.map((job) => <NarrationRecord key={job.id} job={job} onDelete={(target, trigger) => { deleteReturnFocus.current = trigger; setDeleteError(""); setDeleteTarget(target); }} />)}</div>
      </aside>
    </div>
    <ConfirmationDialog open={!!deleteTarget} pending={deleting} title="删除这条配音记录？" description={`${deleteTarget ? `${new Date(deleteTarget.createdAt).toLocaleString("zh-CN")} 的${deleteTarget.mode === "full_track" ? "全文" : "分镜"}配音：` : ""}将删除此记录及其音轨、时间轴、生成清单和文稿快照${deleteTarget?.model === "base" ? "、参考音频及原文副本" : ""}，无法撤销。已保存的音色、原始参考文件、已下载的副本、其他配音记录和 Qwen 预设不受影响。${deleteError ? ` 删除失败：${deleteError}` : ""}`} confirmLabel="删除记录及文件" onCancel={() => setDeleteTarget(undefined)} onConfirm={() => void removeRecord()} returnFocusRef={deleteReturnFocus} />
  </main>;
}
