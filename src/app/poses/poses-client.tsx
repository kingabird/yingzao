"use client";
/* eslint-disable @next/next/no-img-element -- pose images are served by protected dynamic file routes. */

import { FormEvent, useMemo, useRef, useState } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import type { PoseAsset } from "@/lib/pose-assets";
import PoseImageDropzone from "./pose-image-dropzone";
import PoseReaderDialog from "./pose-reader-dialog";
import PoseDetailClient from "./[slug]/pose-detail-client";
import PosePublicationDialog from "./pose-publication-dialog";
import type { PosePublicationPlatform } from "@/lib/pose-publications";

const splitList = (value: string) => value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);

export default function PosesClient({ initialPoses }: { initialPoses: PoseAsset[] }) {
  const [poses, setPoses] = useState(initialPoses);
  const [imageOrientations, setImageOrientations] = useState<Record<string, "portrait" | "landscape">>({});
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [summary, setSummary] = useState("");
  const [tags, setTags] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [partialHref, setPartialHref] = useState("");
  const [readerPose, setReaderPose] = useState<PoseAsset | null>(null);
  const [editorPose, setEditorPose] = useState<PoseAsset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PoseAsset | null>(null);
  const [publishTarget, setPublishTarget] = useState<PoseAsset | null>(null);
  const [publishPlatform, setPublishPlatform] = useState<PosePublicationPlatform | null>(null);
  const [publishFeedback, setPublishFeedback] = useState<{ tone: "working" | "success" | "error"; message: string } | null>(null);
  const returnFocusRef = useRef<HTMLElement>(null);
  const cardActionRef = useRef<HTMLButtonElement>(null);
  const visible = useMemo(() => poses.filter((pose) => {
    const matchesStatus = showArchived || pose.status === "active";
    const haystack = `${pose.name} ${pose.summary} ${pose.tags.join(" ")}`.toLowerCase();
    return matchesStatus && haystack.includes(query.trim().toLowerCase());
  }), [poses, query, showArchived]);

  function openDialog(trigger: HTMLElement) {
    returnFocusRef.current = trigger;
    setDialogOpen(true);
  }

  function rememberImageOrientation(variantId: string, image: HTMLImageElement | null) {
    if (!image?.complete || !image.naturalWidth || !image.naturalHeight) return;
    const next = image.naturalHeight > image.naturalWidth ? "portrait" : "landscape";
    setImageOrientations((current) => current[variantId] === next ? current : { ...current, [variantId]: next });
  }

  function closeDialog() {
    if (saving) return;
    setDialogOpen(false);
    setName("");
    setSummary("");
    setTags("");
    setFile(null);
    setUploadError("");
    setError("");
    setPartialHref("");
  }

  async function createPose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setPartialHref("");
    try {
      const response = await fetch("/api/pose-assets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, summary, tags: splitList(tags) }) });
      const created = await response.json() as PoseAsset | { error: string };
      if (!response.ok || "error" in created) throw new Error("error" in created ? created.error : "无法创建动作");
      if (file) {
        const form = new FormData();
        form.set("file", file);
        form.set("label", "原始参考");
        form.set("role", "original");
        const upload = await fetch(`/api/pose-assets/${created.id}/variants`, { method: "POST", body: form });
        if (!upload.ok) {
          const result = await upload.json().catch(() => ({})) as { error?: string };
          setPartialHref(created.href);
          setError(`动作已创建，但原始参考上传失败：${result.error || "未知错误"}`);
          setPoses((current) => [created, ...current]);
          return;
        }
      }
      const refreshed = await fetch(`/api/pose-assets/${created.id}`, { cache: "no-store" });
      const next = refreshed.ok ? await refreshed.json() as PoseAsset : created;
      setPoses((current) => [next, ...current]);
      setDialogOpen(false);
      setName("");
      setSummary("");
      setTags("");
      setFile(null);
      setUploadError("");
      setError("");
      setPartialHref("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法创建动作");
    } finally {
      setSaving(false);
    }
  }

  function upsertPose(next: PoseAsset) {
    setPoses((current) => [next, ...current.filter((pose) => pose.id !== next.id)].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));
    setReaderPose((current) => current?.id === next.id ? next : current);
    setEditorPose((current) => current?.id === next.id ? next : current);
  }

  async function archivePose() {
    if (!deleteTarget) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/pose-assets/${deleteTarget.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived: true, expectedRevision: deleteTarget.revision }) });
      const body = await response.json() as PoseAsset | { error: string };
      if (!response.ok || "error" in body) throw new Error("error" in body ? body.error : "无法归档动作");
      upsertPose(body);
      setDeleteTarget(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法归档动作");
    } finally {
      setSaving(false);
    }
  }

  return <main className="pose-library-page">
    <header className="pose-hero">
      <div className="pose-heading"><p className="eyebrow">ACTION / REUSABLE SPATIAL REFERENCE</p><div className="pose-title-row"><h1>动作</h1><p>把人体动作保存为独立的视觉控制条件，生成时直接引用图片，不再依赖容易漂移的文字描述。</p></div></div>
      <button className="pose-primary" onClick={(event) => openDialog(event.currentTarget)} type="button">新建动作</button>
    </header>
    <section aria-label="动作筛选" className="pose-toolbar">
      <input aria-label="搜索动作" onChange={(event) => setQuery(event.target.value)} placeholder="搜索名称、简介或标签" type="search" value={query} />
      <label><input checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} type="checkbox" />显示已归档</label>
      <span>{visible.length} / {poses.length} 项</span>
    </section>
    {error && !dialogOpen ? <p className="pose-error" role="alert">{error}</p> : null}
    {visible.length ? <section className="pose-grid" aria-label="动作列表">{visible.map((pose) => {
      const primary = pose.variants.find((variant) => variant.id === pose.primaryVariantId) || pose.variants[0];
      const imageOrientation = primary ? imageOrientations[primary.id] || "landscape" : "landscape";
      return <article className={`pose-card pose-card--${imageOrientation}`} data-image-orientation={imageOrientation} key={pose.id}>
        <button aria-label={`查看 ${pose.name}`} className="pose-card-open" onClick={(event) => { returnFocusRef.current = event.currentTarget; setReaderPose(pose); }} type="button">
          <div className="pose-card-image">{primary ? <img alt={`${pose.name} · ${primary.label}`} onLoad={(event) => rememberImageOrientation(primary.id, event.currentTarget)} ref={(image) => rememberImageOrientation(primary.id, image)} src={`/api/pose-assets/${pose.id}/variants/${primary.id}/file`} /> : <div className="pose-placeholder"><span>NO VISUAL</span><i /></div>}{pose.status === "archived" ? <em>已归档</em> : null}</div>
          <div className="pose-card-copy"><div><h2>{pose.name}</h2><small>R{String(pose.revision).padStart(2, "0")}</small></div><p>{pose.summary || "尚未填写动作说明"}</p><footer><span>{pose.variants.length} 个视觉版本</span><span>{pose.tags.slice(0, 2).join(" · ") || "未添加标签"}</span></footer></div>
        </button>
        <div className="pose-card-actions">
          <button aria-label={`发布 ${pose.name} 到小红书`} className="pose-card-publish" disabled={pose.status === "archived" || !pose.variants.length} onClick={(event) => { cardActionRef.current = event.currentTarget; setPublishTarget(pose); setPublishPlatform("xiaohongshu"); }} title="发布到小红书" type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v6h14v-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></button>
          <button aria-label={`发布 ${pose.name} 到抖音`} className="pose-card-publish pose-card-publish-douyin" disabled={pose.status === "archived" || !pose.variants.length} onClick={(event) => { cardActionRef.current = event.currentTarget; setPublishTarget(pose); setPublishPlatform("douyin"); }} title="发布到抖音" type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M9 18.2a3.2 3.2 0 1 1 2.4-3.1V5.2c1.5 2.1 3.2 3.2 5.6 3.5v2.8c-2.1-.2-3.9-1-5.6-2.4v6a3.2 3.2 0 0 1-2.4 3.1Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></button>
          <button aria-label={`编辑 ${pose.name}`} onClick={(event) => { cardActionRef.current = event.currentTarget; setEditorPose(pose); }} title="编辑" type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m14.7 5.3 4 4M4 20l3.6-.8L19.4 7.4a1.4 1.4 0 0 0 0-2l-.8-.8a1.4 1.4 0 0 0-2 0L4.8 16.4 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></button>
          <button aria-label={`删除 ${pose.name}`} disabled={pose.status === "archived"} onClick={(event) => { cardActionRef.current = event.currentTarget; setDeleteTarget(pose); }} title={pose.status === "archived" ? "动作已归档" : "删除"} type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></button>
        </div>
      </article>;
    })}</section> : <section className="pose-empty"><strong>{poses.length ? "没有符合条件的动作" : "还没有动作"}</strong><p>建议从清晰的中性人体模型或原始参考开始。</p><button onClick={(event) => openDialog(event.currentTarget)} type="button">创建第一个动作</button></section>}

    <DialogSurface className="pose-dialog-surface" labelledBy="pose-create-title" onRequestClose={closeDialog} open={dialogOpen} returnFocusRef={returnFocusRef} size="wide">
      <form className="pose-dialog" onSubmit={createPose}>
        <header><div><p className="eyebrow">NEW ACTION CONTROL</p><h2 id="pose-create-title">新建动作</h2></div><button disabled={saving} onClick={closeDialog} type="button">关闭</button></header>
        <p>原始图只是来源；创建后可继续加入中性模型、OpenPose、接触/深度图和融合参考。</p>
        <div className="pose-form-grid"><label><span>名称</span><input data-dialog-initial-focus required value={name} onChange={(event) => setName(event.target.value)} /></label><label><span>标签</span><input placeholder="交叉腿、坐姿、双手支撑" value={tags} onChange={(event) => setTags(event.target.value)} /></label><label className="wide"><span>说明</span><textarea rows={3} value={summary} onChange={(event) => setSummary(event.target.value)} /></label><div className="wide"><span className="pose-field-label">原始参考图（可选）</span><PoseImageDropzone disabled={saving} file={file} onError={setUploadError} onFileChange={setFile} /></div></div>
        {uploadError ? <p className="pose-error" role="alert">{uploadError}</p> : null}
        {error ? <p className="pose-error" role="alert">{error}{partialHref ? " 动作已保留，可从列表打开编辑。" : null}</p> : null}
        <footer><button disabled={saving} onClick={closeDialog} type="button">取消</button><button className="pose-primary" disabled={saving || Boolean(uploadError)} type="submit">{saving ? "创建中…" : "创建动作"}</button></footer>
      </form>
    </DialogSurface>
    {readerPose ? <PoseReaderDialog key={readerPose.id} pose={readerPose} onClose={() => setReaderPose(null)} onSaved={upsertPose} returnFocusRef={returnFocusRef} /> : null}
    {publishFeedback ? <p className="pose-publish-feedback" data-tone={publishFeedback.tone} role={publishFeedback.tone === "error" ? "alert" : "status"}>{publishFeedback.message}<button aria-label="关闭发布状态" onClick={() => setPublishFeedback(null)} type="button">关闭</button></p> : null}
    {publishTarget && publishPlatform ? <PosePublicationDialog key={`${publishTarget.id}-${publishPlatform}`} onClose={() => { setPublishTarget(null); setPublishPlatform(null); }} onFeedback={setPublishFeedback} platform={publishPlatform} pose={publishTarget} returnFocusRef={cardActionRef} /> : null}
    {editorPose ? <PoseDetailClient initialPose={editorPose} onClose={() => setEditorPose(null)} onSaved={upsertPose} returnFocusRef={cardActionRef} /> : null}
    <ConfirmationDialog confirmLabel="删除动作" description={deleteTarget ? `“${deleteTarget.name}”会从默认动作列表移除并归档，以保留提示词引用和历史资料；动作图片不会被硬删除。` : ""} onCancel={() => setDeleteTarget(null)} onConfirm={() => void archivePose()} open={Boolean(deleteTarget)} pending={saving} returnFocusRef={cardActionRef} title="从动作列表删除？" />
  </main>;
}
