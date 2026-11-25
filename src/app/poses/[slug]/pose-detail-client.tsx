"use client";
/* eslint-disable @next/next/no-img-element -- pose images are served by protected dynamic file routes. */

import { useRef, useState, type RefObject } from "react";
import CloseButton from "@/app/components/close-button";
import MultiImageDropzone from "@/app/components/multi-image-dropzone";
import SelectMenu from "@/app/components/select-menu";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import ImageOverlayActions, { ImageOverlayAction, imageOverlayHostClassName } from "@/app/components/image-overlay-actions";
import type { PoseAsset, PoseVariant, PoseVariantRole } from "@/lib/pose-assets";

const sameProfile = (a: PoseAsset, b: PoseAsset) => a.name === b.name && a.summary === b.summary && JSON.stringify(a.tags) === JSON.stringify(b.tags);

const roleLabels: Record<PoseVariantRole, string> = { original: "原始参考", neutral: "中性人体模型", openpose: "OpenPose 骨架", "contact-depth": "接触 / 深度图", fused: "融合参考", "reference-generated": "参考生成" };
const roleOptions = Object.entries(roleLabels).map(([value, label]) => ({ value, label }));
const splitList = (value: string) => value.split(/[，,]/).map((item) => item.trim()).filter(Boolean);
const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;
const fileStem = (file: File) => file.name.replace(/\.[^.]+$/, "").trim() || "动作图片";

type PoseDetailClientProps = {
  initialPose: PoseAsset;
  onClose?: () => void;
  onSaved?: (pose: PoseAsset) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export default function PoseDetailClient({ initialPose, onClose, onSaved, returnFocusRef }: PoseDetailClientProps) {
  const [pose, setPose] = useState(initialPose);
  const [profileBase, setProfileBase] = useState(initialPose);
  const [role, setRole] = useState<PoseVariantRole>("neutral");
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [retryLabels, setRetryLabels] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [profile, setProfile] = useState({ name: initialPose.name, summary: initialPose.summary, tags: initialPose.tags.join("、") });
  const [deletingVariant, setDeletingVariant] = useState<PoseVariant | null>(null);
  const uploadTriggerRef = useRef<HTMLButtonElement>(null);
  const deleteVariantButtonRef = useRef<HTMLButtonElement>(null);

  function closeUploadDialog() {
    if (saving) return;
    setUploadDialogOpen(false);
    setFiles([]);
    setRetryLabels({});
    setLabel("");
    setUploadError("");
  }

  async function refreshPose() {
    const response = await fetch(`/api/pose-assets/${pose.id}`, { cache: "no-store" });
    if (!response.ok) throw new Error("无法刷新动作");
    const next = await response.json() as PoseAsset;
    setPose(next);
    if (sameProfile(next, profileBase)) setProfileBase(next);
    onSaved?.(next);
  }

  async function patch(changes: Record<string, unknown>, closeAfterSave = false) {
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/pose-assets/${pose.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...changes, expectedRevision: closeAfterSave ? profileBase.revision : pose.revision }) });
      const body = await response.json() as PoseAsset | { error: string };
      if (!response.ok || "error" in body) throw new Error("error" in body ? body.error : "无法更新动作");
      setPose(body);
      if (closeAfterSave) {
        setProfile({ name: body.name, summary: body.summary, tags: body.tags.join("、") });
        setProfileBase(body);
      } else if (sameProfile(body, profileBase)) setProfileBase(body);
      onSaved?.(body);
      if (closeAfterSave) onClose?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法更新动作"); } finally { setSaving(false); }
  }

  async function upload() {
    if (!files.length) return setUploadError("请选择图片");
    setSaving(true); setUploadError("");
    const failed: File[] = [];
    const failedLabels: Record<string, string> = {};
    const failureMessages: string[] = [];
    let uploaded = 0;
    const labelPrefix = label.trim();
    for (const [index, file] of files.entries()) {
      const key = fileKey(file);
      const variantLabel = retryLabels[key] || (labelPrefix ? (files.length === 1 ? labelPrefix : `${labelPrefix} ${index + 1}`) : fileStem(file));
      try {
        const form = new FormData(); form.set("file", file); form.set("role", role); form.set("label", variantLabel);
        const response = await fetch(`/api/pose-assets/${pose.id}/variants`, { method: "POST", body: form });
        const body = await response.json().catch(() => ({})) as { error?: string };
        if (!response.ok) throw new Error(body.error || "无法上传动作版本");
        uploaded += 1;
      } catch (cause) {
        failed.push(file);
        failedLabels[key] = variantLabel;
        failureMessages.push(`${file.name}：${cause instanceof Error ? cause.message : "无法上传"}`);
      }
    }
    setFiles(failed);
    setRetryLabels(failedLabels);
    try {
      if (uploaded) await refreshPose();
      if (failed.length) {
        setUploadError(`${uploaded ? `已上传 ${uploaded} 张；` : ""}${failureMessages.join("；")}`);
      } else {
        setLabel(""); setUploadDialogOpen(false);
      }
    } catch (cause) {
      setUploadError(`${uploaded ? `已上传 ${uploaded} 张；` : ""}${cause instanceof Error ? cause.message : "无法刷新动作"}`);
    } finally { setSaving(false); }
  }

  async function remove(variantId: string) {
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/pose-assets/${pose.id}/variants/${variantId}`, { method: "DELETE" });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || "无法删除动作版本");
      await refreshPose();
      setDeletingVariant(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法删除动作版本"); setDeletingVariant(null); } finally { setSaving(false); }
  }

  const requestClose = onClose || (() => undefined);

  return <>
    <DialogSurface className="pose-editor-dialog" labelledBy="pose-editor-title" onRequestClose={saving || deletingVariant || uploadDialogOpen ? () => undefined : requestClose} open returnFocusRef={returnFocusRef} size="wide">
      <header className="pose-editor-head"><div><p className="eyebrow">EDIT ACTION · R{String(pose.revision).padStart(2, "0")}</p><h2 id="pose-editor-title">编辑动作</h2></div><CloseButton aria-label="关闭动作编辑" className="pose-dialog-close" disabled={saving || Boolean(deletingVariant)} onClick={requestClose} /></header>
      <form className="pose-editor-form" onSubmit={(event) => { event.preventDefault(); void patch({ name: profile.name, summary: profile.summary, tags: splitList(profile.tags) }, true); }}>
        <div className="pose-editor-fields">
          <label className="pose-editor-wide"><span>名称 <b>*</b></span><input data-dialog-initial-focus required value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label>
          <label className="pose-editor-wide"><span>简介</span><textarea placeholder="列表中显示的一句话动作说明" rows={3} value={profile.summary} onChange={(event) => setProfile({ ...profile, summary: event.target.value })} /></label>
          <label className="pose-editor-wide"><span>标签</span><input placeholder="使用逗号分隔多个标签" value={profile.tags} onChange={(event) => setProfile({ ...profile, tags: event.target.value })} /></label>
        </div>
        <section className="pose-editor-variants" aria-labelledby="pose-variants-heading">
          <div className="pose-editor-section-head"><div><span id="pose-variants-heading">图片</span><small>主要参考会成为提示词选择器的默认版本。</small></div><button className="pose-editor-upload-action" disabled={saving || pose.status === "archived"} onClick={() => { setUploadError(""); setUploadDialogOpen(true); }} ref={uploadTriggerRef} type="button">{pose.status === "archived" ? "归档动作不能上传" : "添加图片"}</button></div>
          {pose.variants.length ? <div className="pose-variant-grid">{pose.variants.map((variant) => {
            const isPrimary = pose.primaryVariantId === variant.id;
            return <article data-primary={isPrimary} key={variant.id}>
              <div className={`pose-variant-media ${imageOverlayHostClassName}`}>
                <img alt={`${pose.name} · ${variant.label}`} src={`/api/pose-assets/${pose.id}/variants/${variant.id}/file`} />
                <span className="pose-variant-role">{roleLabels[variant.role]}</span>
                {isPrimary ? <span className="pose-variant-primary-label">主要参考</span> : null}
                <ImageOverlayActions label={`${variant.label}图片操作`}>
                  <ImageOverlayAction aria-label={`将 ${variant.label} 设为主要参考`} aria-pressed={isPrimary} disabled={saving || isPrimary} onClick={() => void patch({ primaryVariantId: variant.id })} title={isPrimary ? "当前主要参考" : "设为主要参考"} tone="primary"><svg aria-hidden="true" fill={isPrimary ? "currentColor" : "none"} viewBox="0 0 24 24"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7" /></svg></ImageOverlayAction>
                  <ImageOverlayAction aria-label={`下载 ${variant.label}`} as="a" download href={`/api/pose-assets/${pose.id}/variants/${variant.id}/file`} title="下载"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 4v11m0 0 4-4m-4 4-4-4M5 20h14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></ImageOverlayAction>
                  <ImageOverlayAction aria-label={`删除 ${variant.label}`} disabled={saving} onClick={(event) => { deleteVariantButtonRef.current = event.currentTarget; setDeletingVariant(variant); }} title="删除" tone="danger"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></ImageOverlayAction>
                </ImageOverlayActions>
              </div>
              <header><h3>{variant.label}</h3><small>{Math.max(1, Math.round(variant.byteSize / 1024))} KB</small></header>
            </article>;
          })}</div> : <div className="pose-empty inline"><strong>暂无视觉版本</strong><p>先上传一张清晰的中性人体模型或原始参考。</p></div>}
        </section>
        {error ? <p className="pose-error" role="alert">{error}</p> : null}
        <footer className="pose-editor-actions">
          {pose.status === "archived" ? <button className="pose-restore-action" disabled={saving} onClick={() => void patch({ archived: false })} type="button">恢复动作</button> : <span />}
          <div><button disabled={saving} onClick={requestClose} type="button">取消</button><button className="pose-primary" disabled={saving} type="submit">{saving ? "保存中…" : "保存"}</button></div>
        </footer>
      </form>
    </DialogSurface>
    <DialogSurface className="pose-upload-dialog" describedBy="pose-upload-description" labelledBy="pose-upload-title" onRequestClose={closeUploadDialog} open={uploadDialogOpen} returnFocusRef={uploadTriggerRef}>
      <form onSubmit={(event) => { event.preventDefault(); void upload(); }}>
        <header><div><p className="eyebrow">ACTION VISUAL</p><h2 id="pose-upload-title">上传动作图片</h2><p id="pose-upload-description">拖入图片或从电脑中选择，并标注这个视觉版本的用途。</p></div><CloseButton aria-label="关闭上传动作图片窗口" disabled={saving} onClick={closeUploadDialog} /></header>
        <div className="pose-upload-fields"><label><span>版本类型</span><SelectMenu ariaLabel="版本类型" disabled={saving} onChange={(value) => setRole(value as PoseVariantRole)} options={roleOptions} value={role} /></label><label><span>版本名称前缀</span><input disabled={saving} placeholder="留空则使用文件名" value={label} onChange={(event) => setLabel(event.target.value)} /></label></div>
        <MultiImageDropzone disabled={saving} files={files} onFilesChange={(nextFiles) => { setFiles(nextFiles); setRetryLabels((current) => Object.fromEntries(Object.entries(current).filter(([key]) => nextFiles.some((file) => fileKey(file) === key)))); setUploadError(""); }} />
        {uploadError ? <p className="pose-error" role="alert">{uploadError}</p> : null}
        <footer><button disabled={saving} onClick={closeUploadDialog} type="button">取消</button><button className="pose-primary" disabled={saving || !files.length} type="submit">{saving ? "上传中…" : `上传${files.length ? ` ${files.length} 张` : "图片"}`}</button></footer>
      </form>
    </DialogSurface>
    <ConfirmationDialog confirmLabel="删除版本" description={deletingVariant ? `将删除“${deletingVariant.label}”及其动作库专属图片，并清除当前提示词中对这一版本的引用；提示词正文、版本历史和既有生成结果不会被修改。` : ""} onCancel={() => setDeletingVariant(null)} onConfirm={() => deletingVariant && void remove(deletingVariant.id)} open={Boolean(deletingVariant)} pending={saving} returnFocusRef={deleteVariantButtonRef} title="删除这个动作版本？" />
  </>;
}
