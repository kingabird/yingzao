"use client";

import LocalOnly from "@/app/components/local-features";
import Link from "next/link";
import { getDigitalAssetRecord, saveDigitalAssetOutfit, uploadDigitalAssetReference, setDigitalAssetReferenceCategory, deleteDigitalAssetReference, saveDigitalAssetLink, deleteDigitalAssetLink, setDigitalAssetArchived, revealDigitalAssetFolder } from "@/lib/digital-asset-client-api";
import { FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, useEffect, useId, useRef, useState } from "react";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import { runArchiveStatusMutation, runReferenceDeleteMutation } from "@/lib/digital-asset-dialog-actions";
import { digitalAssetReferencePreview, profileFieldsFor } from "@/lib/digital-asset-view";
import { DIGITAL_ASSET_KIND_LABELS, canonicalReferenceCategory, referenceCategoriesFor, referenceCategoryLabel } from "@/lib/digital-asset-schema";
import type { DigitalAsset, DigitalAssetLink, DigitalAssetTargetType } from "@/lib/digital-assets";
import type { PoseAsset } from "@/lib/pose-assets";
import ImagePreviewDialog from "../../components/image-preview-dialog";
import DigitalAssetLinkDialog from "../digital-asset-link-dialog";
import DigitalAssetProfileDialog from "../digital-asset-profile-dialog";
import { DigitalAssetDeletionUsages, DigitalAssetReferenceDeleteDialog, useDigitalAssetDeletion } from "../digital-asset-reference-dialogs";
import DigitalAssetReferenceUploadDialog from "../digital-asset-reference-upload-dialog";
import DigitalAssetCodexDialog from "../digital-asset-codex-dialog";
import DigitalAssetReferenceGrid, { type ReferenceGridActions } from "../digital-asset-reference-grid";
import DigitalAssetOutfitsPanel from "../digital-asset-outfits-panel";
import type { ReferenceUploadOptions } from "../digital-asset-reference-upload-dialog";

type LinkTarget = { id: string; title: string; href: string };

function sourceLabel(asset: DigitalAsset) {
  if (asset.source.type === "prompt-result") return "提示词生成结果";
  if (asset.source.type === "external") return "外部来源";
  return "手动创建";
}

export default function DigitalAssetDetailClient({ initialAsset, outfits, projects, videoProjects, prompts, poses }: { initialAsset: DigitalAsset; outfits: DigitalAsset[]; projects: LinkTarget[]; videoProjects: LinkTarget[]; prompts: LinkTarget[]; poses: PoseAsset[] }) {
  const initialLinkTargetId = videoProjects[0]?.id || "";
  const initialLink = initialAsset.videoProjectLinks.find((link) => link.targetId === initialLinkTargetId);
  const [asset, setAsset] = useState(initialAsset);
  const [saving, setSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [archiveConfirmationOpen, setArchiveConfirmationOpen] = useState(false);
  const archiveTriggerRef = useRef<HTMLElement>(null);
  const [openingFolder, setOpeningFolder] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const deletion = useDigitalAssetDeletion(asset, setError);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileTriggerRef = useRef<HTMLElement>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const actionsMenuId = useId();
  const actionsRootRef = useRef<HTMLDivElement>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement>(null);
  const [referenceUploadOpen, setReferenceUploadOpen] = useState(false);
  const [referenceUploading, setReferenceUploading] = useState(false);
  const referenceUploadTriggerRef = useRef<HTMLButtonElement>(null);
  const uploadReturnFocusRef = useRef<HTMLElement>(null);
  const [uploadOutfitGroupId, setUploadOutfitGroupId] = useState("");
  const [uploadInitialRole, setUploadInitialRole] = useState("other");
  const [codexDialogOpen, setCodexDialogOpen] = useState(false);
  const codexDialogTriggerRef = useRef<HTMLButtonElement>(null);
  const [referenceFilter, setReferenceFilter] = useState("all");
  const [referenceSavingId, setReferenceSavingId] = useState("");
  const [previewReferenceId, setPreviewReferenceId] = useState<string | null>(null);
  const [previewReferenceScopeIds, setPreviewReferenceScopeIds] = useState<string[] | null>(null);
  const [deleteReferenceId, setDeleteReferenceId] = useState<string | null>(null);
  const [referenceDeleting, setReferenceDeleting] = useState(false);
  const referencePreviewTriggerRef = useRef<HTMLElement>(null);
  const referenceDeleteTriggerRef = useRef<HTMLElement>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const linkDialogTriggerRef = useRef<HTMLButtonElement>(null);
  const [linkType, setLinkType] = useState<DigitalAssetTargetType>("video-project");
  const [linkTargetId, setLinkTargetId] = useState(initialLinkTargetId);
  const [linkRole, setLinkRole] = useState(initialLink?.role || "");
  const [linkNote, setLinkNote] = useState(initialLink?.note || "");
  const [linkReferenceIds, setLinkReferenceIds] = useState<string[]>(initialLink?.referenceIds || []);

  useEffect(() => {
    if (!actionsOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!actionsRootRef.current?.contains(event.target as Node)) setActionsOpen(false);
    }
    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setActionsOpen(false);
      actionsTriggerRef.current?.focus();
    }
    function closeOnViewportGesture() { setActionsOpen(false); }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("wheel", closeOnViewportGesture, { passive: true });
    window.addEventListener("touchmove", closeOnViewportGesture, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("wheel", closeOnViewportGesture);
      window.removeEventListener("touchmove", closeOnViewportGesture);
    };
  }, [actionsOpen]);

  function focusAction(position: "first" | "last" = "first") {
    requestAnimationFrame(() => {
      const items = Array.from(actionsRootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);
      items[position === "first" ? 0 : items.length - 1]?.focus();
    });
  }

  function toggleActions(event: ReactMouseEvent<HTMLButtonElement>) {
    setActionsOpen((open) => {
      const next = !open;
      if (next && event.detail === 0) focusAction();
      return next;
    });
  }

  function handleActionsTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setActionsOpen(true);
    focusAction(event.key === "ArrowUp" ? "last" : "first");
  }

  function handleActionsKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") { setActionsOpen(false); return; }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | undefined;
    if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  async function refreshAsset() {
    const next = await getDigitalAssetRecord(asset.id);
    setAsset(next);
    return next;
  }

  async function uploadReferences(files: File[], options: ReferenceUploadOptions) {
    if (!files.length) return { success: false, error: "请选择参考图片" };
    setReferenceUploading(true); setError(""); setMessage("");
    let uploadedCount = 0;
    let outfitGroupId = options.outfitGroupId || "";
    try {
      if (options.newOutfitGroupName) {
        const result = await saveDigitalAssetOutfit(asset.id, { name: options.newOutfitGroupName, sourceAssetId: options.sourceAssetId });
        setAsset(result);
        outfitGroupId = result.outfitGroups!.at(-1)!.id;
      }
      for (const [index, file] of files.entries()) {
        const form = new FormData();
        form.set("file", file);
        form.set("label", files.length === 1 && options.label.trim() ? options.label : file.name);
        form.set("role", options.role);
        if (outfitGroupId) form.set("outfitGroupId", outfitGroupId);
        else if (options.sourceAssetId) form.set("sourceAssetId", options.sourceAssetId);
        try { await uploadDigitalAssetReference(asset.id, form); }
        catch (cause) { throw new Error(`第 ${index + 1} 张图片未保存：${cause instanceof Error ? cause.message : "上传失败"}`); }
        uploadedCount += 1;
      }
      await refreshAsset(); setMessage(files.length > 1 ? `${files.length} 张参考图已保存` : "参考图已保存");
      return { success: true };
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : "无法保存参考图";
      setError(reason);
      await refreshAsset().catch(() => undefined);
      return { success: false, error: reason, uploadedCount, outfitGroupId };
    } finally { setReferenceUploading(false); }
  }

  async function changeReferenceCategory(referenceId: string, role: string) {
    setReferenceSavingId(referenceId); setError(""); setMessage("");
    try {
      const result = await setDigitalAssetReferenceCategory(asset.id, referenceId, role);
      setAsset(result); setMessage(`参考图已归入“${referenceCategoryLabel(result.kind, role)}”`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法更新参考图分类"); } finally { setReferenceSavingId(""); }
  }

  async function deleteReference() {
    if (!deleteReferenceId || referenceDeleting) return;
    const deletingReference = asset.references.find((reference) => reference.id === deleteReferenceId);
    if (!deletingReference) { setDeleteReferenceId(null); return; }
    setReferenceDeleting(true); setError(""); setMessage("");
    try {
      const result = await runReferenceDeleteMutation({
        request: () => deleteDigitalAssetReference(asset.id, deletingReference.id),
        returnFocusRef: referenceDeleteTriggerRef,
        successFocusTarget: referenceUploadTriggerRef.current,
      });
      setAsset(result);
      setLinkReferenceIds((current) => current.filter((id) => id !== deletingReference.id));
      if (previewReferenceId === deletingReference.id) setPreviewReferenceId(null);
      setDeleteReferenceId(null);
      setMessage(`参考图“${deletingReference.label}”已删除`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法删除参考图");
      setDeleteReferenceId(null);
    } finally { setReferenceDeleting(false); }
  }

  function changeLinkType(next: DigitalAssetTargetType) {
    setLinkType(next);
    const targetId = (next === "project" ? projects : next === "video-project" ? videoProjects : prompts)[0]?.id || "";
    changeLinkTarget(next, targetId);
  }

  function changeLinkTarget(targetType: DigitalAssetTargetType, targetId: string) {
    setLinkTargetId(targetId);
    const existing = (targetType === "project" ? asset.projectLinks : targetType === "video-project" ? asset.videoProjectLinks : asset.promptLinks).find((link) => link.targetId === targetId);
    setLinkRole(existing?.role || "");
    setLinkNote(existing?.note || "");
    setLinkReferenceIds(existing?.referenceIds || []);
  }

  function toggleLinkReference(referenceId: string) {
    setLinkReferenceIds((current) => current.includes(referenceId) ? current.filter((id) => id !== referenceId) : [...current, referenceId]);
  }

  async function saveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await saveDigitalAssetLink(asset.id, { targetType: linkType, targetId: linkTargetId, role: linkRole, note: linkNote, referenceIds: linkReferenceIds });
      setAsset(result); setLinkDialogOpen(false); setMessage(linkReferenceIds.length ? `资产关联已保存，并选择了 ${linkReferenceIds.length} 张参考图` : "资产关联已保存，仅传入文字档案");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法保存关联"); } finally { setSaving(false); }
  }

  async function removeLink(targetType: DigitalAssetTargetType, targetId: string) {
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await deleteDigitalAssetLink(asset.id, { targetType, targetId });
      setAsset(result); setMessage("资产关联已移除");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法移除关联"); } finally { setSaving(false); }
  }

  async function updateArchiveStatus(archived: boolean) {
    if (statusSaving) return;
    setStatusSaving(true); setError(""); setMessage("");
    try {
      const result = await runArchiveStatusMutation(() => setDigitalAssetArchived(asset.id, archived, asset.revision), () => setArchiveConfirmationOpen(false));
      setAsset(result); setMessage(archived ? "资产已归档" : "资产已恢复使用");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "无法更新归档状态"); } finally { setStatusSaving(false); }
  }

  function requestArchiveChange(trigger: HTMLElement) {
    archiveTriggerRef.current = trigger;
    if (asset.status === "archived") void updateArchiveStatus(false);
    else setArchiveConfirmationOpen(true);
  }

  async function openAssetFolder() {
    if (openingFolder) return;
    setOpeningFolder(true); setError(""); setMessage("");
    try {
      await revealDigitalAssetFolder(asset.id);
      setMessage("已在 Finder 中打开资产文件夹");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法打开数字资产文件夹");
    } finally {
      setOpeningFolder(false);
    }
  }

  const targetOptions = linkType === "project" ? projects : linkType === "video-project" ? videoProjects : prompts;
  const referenceCategories = referenceCategoriesFor(asset.kind);
  const referenceCountFor = (category: string) => asset.references.filter((reference) => canonicalReferenceCategory(asset.kind, reference.role) === category).length;
  const visibleReferences = referenceFilter === "all" ? asset.references : asset.references.filter((reference) => canonicalReferenceCategory(asset.kind, reference.role) === referenceFilter);
  const previewReferences = previewReferenceScopeIds ? asset.references.filter((reference) => previewReferenceScopeIds.includes(reference.id)) : visibleReferences;
  const referencePreview = digitalAssetReferencePreview(asset.id, asset.name, previewReferences, previewReferenceId);
  const referenceActions: ReferenceGridActions = {
    onPreview: (id, trigger, referenceIds) => { referencePreviewTriggerRef.current = trigger; setPreviewReferenceScopeIds(referenceIds); setPreviewReferenceId(id); },
    onDelete: (id, trigger) => { referenceDeleteTriggerRef.current = trigger; setDeleteReferenceId(id); },
    onCategoryChange: changeReferenceCategory,
    savingId: referenceSavingId,
    deleting: referenceDeleting,
  };
  const heroProfileFields = profileFieldsFor(asset.kind).map((field) => ({ ...field, value: asset.profile[field.key]?.trim() || "" })).filter((field) => field.value);
  const heroProfileCount = heroProfileFields.length + (asset.aliases.length ? 1 : 0) + (asset.tags.length ? 1 : 0);
  if (deletion.cleanupPending) {
    return <div className="asset-deletion-usages" role="alert"><p>资产档案已删除，部分暂存参考图清理失败。</p><Link href="/digital-assets">返回数字资产</Link></div>;
  }
  return (
    <>
      <header className="asset-detail-hero" data-kind={asset.kind}>
        <div className="asset-detail-mark"><span>{DIGITAL_ASSET_KIND_LABELS[asset.kind]}</span><strong>R{String(asset.revision).padStart(2, "0")}</strong></div>
        <div className="asset-detail-copy">
          <p className="eyebrow">IDENTITY RECORD{asset.status === "archived" ? " / ARCHIVED" : ""}</p>
          <div className="asset-detail-title-row"><h1>{asset.name}</h1><p>{asset.summary || "尚未填写资产简介"}</p></div>
          <section aria-label="资产档案摘要" className="asset-hero-profile">
            <header><span>资产档案</span><small>{heroProfileCount ? `${heroProfileCount} 项资料` : "等待补充"}</small></header>
            {heroProfileCount ? <dl>
              {asset.aliases.length ? <div><dt>别名</dt><dd>{asset.aliases.join("、")}</dd></div> : null}
              {asset.tags.length ? <div><dt>标签</dt><dd>{asset.tags.join("、")}</dd></div> : null}
              {heroProfileFields.map((field) => <div key={field.key}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}
            </dl> : <p>还没有完整档案，可从右侧进入编辑。</p>}
          </section>
        </div>
        <div className="asset-detail-actions" ref={actionsRootRef}>
          <button aria-controls={actionsMenuId} aria-expanded={actionsOpen} aria-haspopup="menu" aria-label="更多资产操作" className="asset-detail-actions-trigger" onClick={toggleActions} onKeyDown={handleActionsTriggerKeyDown} ref={actionsTriggerRef} type="button">
            <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
          </button>
          {actionsOpen ? <div aria-label="资产操作" className="asset-detail-actions-menu" id={actionsMenuId} onKeyDown={handleActionsKeyDown} role="menu">
            <button className="asset-profile-edit-trigger" onClick={() => { setActionsOpen(false); profileTriggerRef.current = actionsTriggerRef.current; setProfileOpen(true); }} role="menuitem" type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="m14.7 5.3 4 4M4 20l3.6-.8L19.4 7.4a1.4 1.4 0 0 0 0-2l-.8-.8a1.4 1.4 0 0 0-2 0L4.8 16.4 4 20Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg><span>编辑档案</span></button>
            <LocalOnly><button className="asset-folder-open-trigger" disabled={openingFolder} onClick={() => { setActionsOpen(false); void openAssetFolder(); }} role="menuitem" type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M3.5 7.5h6l1.8 2h9.2v8.8a2.2 2.2 0 0 1-2.2 2.2H5.7a2.2 2.2 0 0 1-2.2-2.2V7.5Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M12 13.5h5m-2.5-2.5v5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg><span>{openingFolder ? "打开中…" : "打开文件夹"}</span></button></LocalOnly>
            <button disabled={statusSaving} onClick={() => { const trigger = actionsTriggerRef.current; if (!trigger) return; setActionsOpen(false); requestArchiveChange(trigger); }} role="menuitem" type="button">{statusSaving ? "处理中…" : asset.status === "active" ? "归档资产" : "恢复使用"}</button>
            <button className="asset-delete-trigger" disabled={deletion.checking || saving || statusSaving || referenceUploading || referenceDeleting || Boolean(referenceSavingId)} onClick={() => {
              setActionsOpen(false);
              actionsTriggerRef.current?.focus();
              setMessage("");
              void deletion.check();
            }} role="menuitem" type="button">{deletion.checking ? "检查引用中…" : "永久删除资产"}</button>
          </div> : null}
        </div>
      </header>

      <div aria-live="polite" className="asset-feedback">{message ? <p data-state="success">{message}</p> : null}{error ? <p data-state="error" role="alert">{error}</p> : null}</div>

      <DigitalAssetDeletionUsages usages={deletion.usages} targets={{ project: projects, "video-project": videoProjects, prompt: prompts }} />
      <div className="asset-detail-layout">
        <div className="asset-detail-main">
          <section className="asset-detail-panel"><header><div><p className="eyebrow">REFERENCE SET</p><h2>参考图</h2></div><div className="asset-reference-heading-actions"><span>{asset.references.length} 张</span>{asset.kind === "character" ? <LocalOnly><button className="asset-reference-codex-trigger" disabled={!asset.references.length || asset.status === "archived"} onClick={() => setCodexDialogOpen(true)} ref={codexDialogTriggerRef} type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M5 12h12m-4.5-4.5L17 12l-4.5 4.5M4 4.5h16v15H4z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg><span>人物生成</span></button></LocalOnly> : null}<button className="asset-reference-upload-trigger" onClick={(event) => { uploadReturnFocusRef.current = event.currentTarget; setUploadInitialRole(referenceFilter === "all" ? "other" : referenceFilter); setUploadOutfitGroupId(""); setReferenceUploadOpen(true); }} ref={referenceUploadTriggerRef} type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg><span>上传图片</span></button></div></header>
            {asset.references.length || asset.outfitGroups?.length ? <><div aria-label="参考图分类" className="asset-reference-tabs" role="tablist"><button aria-controls="asset-reference-panel" aria-selected={referenceFilter === "all"} onClick={() => setReferenceFilter("all")} role="tab" type="button"><span>全部</span><strong>{asset.references.length}</strong></button>{referenceCategories.map((category) => <button aria-controls="asset-reference-panel" aria-selected={referenceFilter === category.key} key={category.key} onClick={() => setReferenceFilter(category.key)} role="tab" type="button"><span>{category.label}</span><strong>{referenceCountFor(category.key)}</strong></button>)}</div><div aria-live="polite" className="asset-reference-panel" id="asset-reference-panel" role="tabpanel">{asset.kind === "character" && referenceFilter === "outfit" ? <DigitalAssetOutfitsPanel actions={referenceActions} asset={asset} onSaved={(next) => { setAsset(next); setMessage("穿搭已保存"); setError(""); }} onUpload={(groupId, trigger) => { uploadReturnFocusRef.current = trigger; setUploadInitialRole("outfit"); setUploadOutfitGroupId(groupId); setReferenceUploadOpen(true); }} outfits={outfits} /> : visibleReferences.length ? <DigitalAssetReferenceGrid actions={referenceActions} asset={asset} outfits={outfits} references={visibleReferences} /> : <div className="asset-reference-empty"><strong>此分类暂无图片</strong><p>可以在“全部”中为图片重新选择分类。</p></div>}</div></> : <div className="asset-detail-empty"><strong>尚未保存参考图</strong><p>添加能稳定识别这个资产的角度、细节或空间画面。</p></div>}
          </section>

        </div>

        <aside className="asset-detail-aside">
          <section className="asset-detail-panel"><header><div><p className="eyebrow">LINKED CONTEXT</p><h2>项目与提示词</h2></div><button aria-label="添加关联" className="asset-link-add-trigger" disabled={asset.status === "archived"} onClick={() => setLinkDialogOpen(true)} ref={linkDialogTriggerRef} type="button"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" /></svg></button></header>
            <LinkList links={asset.projectLinks} onRemove={removeLink} references={asset.references} targetType="project" targets={projects} />
            <LinkList links={asset.videoProjectLinks} onRemove={removeLink} references={asset.references} targetType="video-project" targets={videoProjects} />
            <LinkList links={asset.promptLinks} onRemove={removeLink} references={asset.references} targetType="prompt" targets={prompts} />
            {asset.projectLinks.length + asset.videoProjectLinks.length + asset.promptLinks.length === 0 ? <p className="asset-link-empty">尚未添加项目或提示词关联。</p> : null}
          </section>
          <section className="asset-detail-panel asset-record-meta"><header><div><p className="eyebrow">RECORD</p><h2>记录信息</h2></div></header><dl><div><dt>来源</dt><dd>{sourceLabel(asset)}</dd></div><div><dt>修订</dt><dd>R{String(asset.revision).padStart(2, "0")}</dd></div><div><dt>创建</dt><dd>{asset.createdAt.slice(0, 10)}</dd></div><div><dt>更新</dt><dd>{asset.updatedAt.slice(0, 10)}</dd></div></dl>{asset.source.originalUrl ? <p>原始地址：<code>{asset.source.originalUrl}</code></p> : null}</section>
        </aside>
      </div>
      {profileOpen ? <DigitalAssetProfileDialog asset={asset} onClose={() => setProfileOpen(false)} onSaved={(nextAsset) => { setAsset(nextAsset); setMessage("资产档案已保存"); setError(""); }} returnFocusRef={profileTriggerRef} /> : null}
      <ImagePreviewDialog onActiveChange={setPreviewReferenceId} onClose={() => setPreviewReferenceId(null)} preview={referencePreview} returnFocusRef={referencePreviewTriggerRef} />
      <DigitalAssetReferenceDeleteDialog label={asset.references.find((reference) => reference.id === deleteReferenceId)?.label || null} onCancel={() => setDeleteReferenceId(null)} onConfirm={deleteReference} pending={referenceDeleting} returnFocusRef={referenceDeleteTriggerRef} />
      {referenceUploadOpen ? <DigitalAssetReferenceUploadDialog initialRole={uploadInitialRole} initialOutfitGroupId={uploadOutfitGroupId} kind={asset.kind} outfitGroups={asset.outfitGroups} outfits={outfits.map((outfit) => ({ id: outfit.id, name: outfit.name }))} onClose={() => setReferenceUploadOpen(false)} onUpload={uploadReferences} open pending={referenceUploading} returnFocusRef={uploadReturnFocusRef} /> : null}
      {codexDialogOpen ? <DigitalAssetCodexDialog asset={asset} onClose={() => setCodexDialogOpen(false)} onSent={(nextMessage) => { setMessage(nextMessage); setError(""); }} open outfits={outfits} poses={poses} returnFocusRef={codexDialogTriggerRef} /> : null}
      <DigitalAssetLinkDialog asset={asset} linkNote={linkNote} linkReferenceIds={linkReferenceIds} linkRole={linkRole} linkTargetId={linkTargetId} linkType={linkType} onChangeNote={setLinkNote} onChangeRole={setLinkRole} onChangeTarget={(targetId) => changeLinkTarget(linkType, targetId)} onChangeType={changeLinkType} onClearReferences={() => setLinkReferenceIds([])} onClose={() => setLinkDialogOpen(false)} onSelectAllReferences={() => setLinkReferenceIds(asset.references.map((reference) => reference.id))} onSubmit={saveLink} onToggleReference={toggleLinkReference} open={linkDialogOpen} returnFocusRef={linkDialogTriggerRef} saving={saving} targetOptions={targetOptions} />
      <ConfirmationDialog
        confirmLabel="永久删除"
        description="将永久删除资产档案及库内参考图副本。来源文件和已保存的项目快照会保留。"
        onCancel={deletion.cancel}
        onConfirm={() => { void deletion.confirm(); }}
        open={deletion.confirmationOpen}
        pending={deletion.pending}
        returnFocusRef={actionsTriggerRef}
        title={"永久删除“" + asset.name + "”？"}
      />
      <ConfirmationDialog confirmLabel="归档资产" description="归档后会保留资产档案、参考图、修订记录和既有项目或提示词关联，但会阻止新的关联与生成上下文；恢复使用后可再次复用。" mode="neutral" onCancel={() => setArchiveConfirmationOpen(false)} onConfirm={() => { void updateArchiveStatus(true); }} open={archiveConfirmationOpen} pending={statusSaving} pendingLabel="归档中…" returnFocusRef={archiveTriggerRef} title={`归档“${asset.name}”？`} />
    </>
  );
}

function LinkList({ links, targets, references, targetType, onRemove }: { links: DigitalAssetLink[]; targets: LinkTarget[]; references: DigitalAsset["references"]; targetType: DigitalAssetTargetType; onRemove: (type: DigitalAssetTargetType, id: string) => void }) {
  if (!links.length) return null;
  return <div className="asset-link-list"><h3>{targetType === "project" ? "外部关联" : targetType === "video-project" ? "视频项目" : "提示词"}</h3>{links.map((link) => { const target = targets.find((item) => item.id === link.targetId); const selectedReferences = references.filter((reference) => (link.referenceIds || []).includes(reference.id)); return <article key={link.targetId}><div><Link href={target?.href || "#"}>{target?.title || link.targetId}</Link><span>{link.role || "未标注用途"}</span><small>{selectedReferences.length ? `传入 ${selectedReferences.length} 张：${selectedReferences.map((reference) => reference.label).join("、")}` : "仅传入文字档案"}</small>{link.note ? <p>{link.note}</p> : null}</div><button aria-label={`移除与${target?.title || link.targetId}的关联`} onClick={() => onRemove(targetType, link.targetId)} type="button">移除</button></article>; })}</div>;
}
