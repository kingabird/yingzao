"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import CloseButton from "@/app/components/close-button";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { ApiClientError } from "@/lib/api-client";
import type { VideoProject, VideoProjectListItem } from "@/lib/video-projects";
import { deleteVideoProjectRecord, setVideoProjectArchive } from "@/lib/video-workspace-api";
import VideoProjectDeleteDialog from "./video-project-delete-dialog";

const blank = { title: "", brief: "", aspectRatio: "9:16", targetDurationSec: "15" };
const aspectRatioOptions = [
  { label: "竖版 9:16", value: "9:16" },
  { label: "横版 16:9", value: "16:9" },
  { label: "方形 1:1", value: "1:1" },
];

function projectCoverFrame(project: VideoProjectListItem) {
  return project.shots.flatMap((shot) => shot.frames.map((frame) => ({ shotId: shot.id, frame })))[0];
}

export default function VideoProjectsClient({ initialProjects }: { initialProjects: VideoProjectListItem[] }) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  const [form, setForm] = useState(blank);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VideoProjectListItem | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [projectError, setProjectError] = useState("");
  const [message, setMessage] = useState("");
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const currentFilterRef = useRef<HTMLButtonElement>(null);
  const visibleProjects = projects.filter((project) => Boolean(project.archivedAt) === showArchived);
  const archivedCount = projects.filter((project) => project.archivedAt).length;

  function openCreateDialog(trigger: HTMLButtonElement) {
    createTriggerRef.current = trigger;
    setError("");
    setOpen(true);
  }

  function closeCreateDialog() {
    if (saving) return;
    setOpen(false);
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSaving(true);
    try {
      const response = await fetch("/api/video-projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...form, targetDurationSec: Number(form.targetDurationSec) }) });
      const result = await response.json() as VideoProject | { error: string };
      if (!response.ok || "error" in result) throw new Error("error" in result ? result.error : "无法创建项目");
      setProjects((items) => [{ ...result, shotCount: 0, durationSec: 0, progress: 0, updatedLabel: "刚刚" }, ...items]);
      setOpen(false); setForm(blank); router.push(result.href); router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "无法创建项目"); }
    finally { setSaving(false); }
  }

  async function changeProjectLifecycle(project: VideoProjectListItem, action: "archive" | "restore" | "delete") {
    if (pendingId) return;
    const deleting = action === "delete";
    const archived = action === "archive";
    const failure = deleting ? "无法删除视频项目" : archived ? "无法归档视频项目" : "无法恢复视频项目";
    setPendingId(project.id);
    setProjectError("");
    setMessage("");
    try {
      if (deleting) {
        await deleteVideoProjectRecord(project.id);
        deleteTriggerRef.current = currentFilterRef.current;
        setProjects((items) => items.filter((item) => item.id !== project.id));
      } else {
        const updated = await setVideoProjectArchive(project.id, archived);
        setProjects((items) => [updated, ...items.filter((item) => item.id !== updated.id)]);
        currentFilterRef.current?.focus();
      }
      setMessage(`“${project.title}”已${deleting ? "删除" : archived ? "归档" : "恢复"}`);
    } catch (reason) {
      if (reason instanceof ApiClientError && reason.code === "video_project_cleanup_pending") {
        setProjects((items) => items.map((item) => item.id === project.id ? { ...item, deleting: true } : item));
        deleteTriggerRef.current = currentFilterRef.current;
      }
      setProjectError(reason instanceof Error ? reason.message : failure);
    } finally {
      if (deleting) setDeleteTarget(null);
      setPendingId(null);
    }
  }

  return <main className="videos-page">
    <header className="videos-header"><div><p className="eyebrow">VIDEO PROJECTS / LOCAL WORKBENCH</p><h1>视频项目</h1><p>将故事拆成可复用的分镜、关键帧和生成提示词包。当前仅保存本地草稿，不调用视频模型。</p></div><button className="primary-button" onClick={(event) => openCreateDialog(event.currentTarget)} type="button">新建项目 <span aria-hidden="true">→</span></button></header>
    <section className="videos-project-archive" aria-labelledby="video-project-list-heading">
      <div className="videos-list-heading">
        <h2 id="video-project-list-heading">{visibleProjects.length} 个项目</h2>
        <div aria-label="按归档状态筛选" className="video-project-filters" role="group">
          <button aria-pressed={!showArchived} onClick={() => setShowArchived(false)} ref={!showArchived ? currentFilterRef : null} type="button">当前项目 {projects.length - archivedCount}</button>
          <button aria-pressed={showArchived} onClick={() => setShowArchived(true)} ref={showArchived ? currentFilterRef : null} type="button">已归档 {archivedCount}</button>
        </div>
      </div>
      {message ? <p aria-live="polite" className="video-workbench-message">{message}</p> : null}
      {projectError ? <p className="video-form-error" role="alert">{projectError}</p> : null}
      {visibleProjects.length ? <div className="videos-grid">{visibleProjects.map((project, index) => {
        const cover = projectCoverFrame(project);
        const layoutClass = project.aspectRatio === "9:16" ? "video-card--portrait" : project.aspectRatio === "16:9" ? "video-card--landscape" : "video-card--stacked";
        return <article className="video-card-entry" key={project.id}>
          {project.deleting ? <div className="video-card video-card-cleanup"><strong>{project.title}</strong><span>删除未完成</span></div> :
          <Link className={`video-card ${layoutClass}`} data-aspect-ratio={project.aspectRatio} href={project.href}>
          <span className={`video-card-art ${["sky", "ink", "dawn"][index % 3]}`} aria-hidden={!cover}>
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- project-local frame files use an API media route.
              <img alt="" src={`/api/video-projects/${project.id}/shots/${cover.shotId}/frames/${cover.frame.id}/file${project.activeVersionId ? `?version=${encodeURIComponent(project.activeVersionId)}` : ""}`} />
            ) : null}
            <i>{project.targetDurationSec} 秒</i>
          </span>
          <span className="video-card-content">
            <span className="video-card-summary"><strong>{project.title}</strong><span className="video-card-brief">{project.brief}</span></span>
            <span className="video-card-details"><span className="video-card-meta">{project.aspectRatio} · {project.shotCount} 个镜头 · {project.durationSec}/{project.targetDurationSec} 秒</span><span className="video-card-progress"><i style={{ width: `${project.progress}%` }} /></span><span className="video-card-bottom"><b>{project.progress}%</b><small>{project.updatedLabel}</small></span></span>
          </span>
          </Link>}
          <div aria-label={`${project.title}的项目操作`} className="video-card-actions" role="group">
            {!project.deleting ? <button disabled={pendingId !== null} onClick={() => void changeProjectLifecycle(project, project.archivedAt ? "restore" : "archive")} type="button">{project.archivedAt ? "恢复" : "归档"}</button> : null}
            <button className="video-card-delete" disabled={pendingId !== null} onClick={(event) => {
              deleteTriggerRef.current = event.currentTarget;
              setProjectError("");
              setDeleteTarget(project);
            }} type="button">{project.deleting ? "重试删除" : "删除"}</button>
          </div>
        </article>;
      })}</div> : showArchived ? <div className="video-empty"><h2>暂无已归档项目</h2></div> :
        <div className="video-empty"><h2>暂无当前项目</h2><button type="button" onClick={(event) => openCreateDialog(event.currentTarget)}>新建视频项目</button></div>}
    </section>
    <VideoProjectDeleteDialog
      project={deleteTarget}
      onCancel={() => setDeleteTarget(null)}
      onConfirm={() => { if (deleteTarget) void changeProjectLifecycle(deleteTarget, "delete"); }}
      pending={pendingId !== null}
      returnFocusRef={deleteTriggerRef}
    />
    <DialogSurface labelledBy="video-dialog-title" onRequestClose={closeCreateDialog} open={open} returnFocusRef={createTriggerRef} size="standard"><form className="video-project-form" onSubmit={createProject}><div className="video-form-head"><div><p className="eyebrow">NEW VIDEO PROJECT</p><h2 id="video-dialog-title">建立视频草稿</h2></div><CloseButton aria-label="关闭" className="video-dialog-close" disabled={saving} onClick={closeCreateDialog} /></div><label>项目名称<input data-dialog-initial-focus required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label><label>故事简介<textarea required rows={4} value={form.brief} onChange={(event) => setForm({ ...form, brief: event.target.value })} placeholder="例如：女孩在咖啡馆收到第二杯咖啡，完成一次克制的情绪转折。" /></label><div className="video-form-columns"><label>画幅<SelectMenu ariaLabel="画幅" onChange={(aspectRatio) => setForm({ ...form, aspectRatio })} options={aspectRatioOptions} value={form.aspectRatio} /></label><label>目标时长（秒）<input min="1" max="900" required type="number" value={form.targetDurationSec} onChange={(event) => setForm({ ...form, targetDurationSec: event.target.value })} /></label></div>{error ? <p className="video-form-error" role="alert">{error}</p> : null}<div className="video-form-actions"><button disabled={saving} type="button" onClick={closeCreateDialog}>取消</button><button disabled={saving} type="submit">{saving ? "创建中…" : "创建项目"}</button></div></form></DialogSurface>
  </main>;
}
