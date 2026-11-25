"use client";
/* eslint-disable @next/next/no-img-element -- 本地结果地址和采集素材不能预先配置 Next 图片域名。 */

import LocalOnly from "@/app/components/local-features";
import { type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, useEffect, useRef, useState } from "react";
import ImageCarousel from "../components/image-carousel";
import ImageOverlayActions, { ImageOverlayAction, imageOverlayHostClassName } from "../components/image-overlay-actions";
import SaveAsDigitalAssetDialog from "../digital-assets/save-as-digital-asset-dialog";
import { promptResultMediaUrl, promptResultSourceLabel } from "@/lib/prompt-assets";
import { canExpandPromptPreview, promptPreviewSlideClass } from "@/lib/prompt-preview";
import type { PromptMediaType } from "@/lib/prompts";
import type { usePromptDetail } from "./use-prompt-detail";

const mediaLabel: Record<PromptMediaType, string> = { image: "图片提示词", video: "视频提示词" };

export default function PromptPreviewPanel({ controller }: { controller: ReturnType<typeof usePromptDetail>["preview"] }) {
  const {
    selected, previewMode, sourceAssets, activeSourceAsset, activeResult, loading, error, activeSourceLabel,
    sourcePreviewImages, generatedPreviewImages, previewSlideDirection, showPreviewNavigation, deletingAssetId,
    deletingResultId, previewActionKeys, openingImageFolder, uploadingImage, currentUploadCopy, draft,
    setPreviewMode, setActiveSourceAssetId, setActiveResultId, setPreviewImage, setConfirmationTarget,
    openUpload, changePreview, openCurrentImageFolder,
  } = controller;
  const [previewActionsOpen, setPreviewActionsOpen] = useState(false);
  const previewActionsRef = useRef<HTMLDivElement>(null);
  const previewActionsTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!previewActionsOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node) || previewActionsRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-dialog-portal]")) return;
      setPreviewActionsOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setPreviewActionsOpen(false);
      previewActionsTriggerRef.current?.focus();
    }
    function closeOnViewportGesture() {
      setPreviewActionsOpen(false);
    }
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
  }, [previewActionsOpen]);

  function focusPreviewAction(position: "first" | "last" = "first") {
    requestAnimationFrame(() => {
      const items = Array.from(previewActionsRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      items[position === "first" ? 0 : items.length - 1]?.focus();
    });
  }

  function togglePreviewActions(event: ReactMouseEvent<HTMLButtonElement>) {
    setPreviewActionsOpen((open) => {
      const next = !open;
      if (next && event.detail === 0) focusPreviewAction();
      return next;
    });
  }

  function handlePreviewActionsTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setPreviewActionsOpen(true);
    focusPreviewAction(event.key === "ArrowUp" ? "last" : "first");
  }

  function closePreviewActions() {
    setPreviewActionsOpen(false);
    requestAnimationFrame(() => previewActionsTriggerRef.current?.focus());
  }

  function handlePreviewActionsKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'));
    if (!items.length) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    let nextIndex: number | undefined;
    if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % items.length;
    else if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + items.length) % items.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = items.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    items[nextIndex]?.focus();
  }

  return (
    <section className="preview-panel">
      <div className="preview-head">
        <div><p className="eyebrow">MEDIA PREVIEW</p><h2>{selected ? previewMode === "source" ? activeSourceAsset ? "参考素材" : "尚未关联参考素材" : activeResult ? "生成结果" : "尚未关联生成结果" : "等待创建"}</h2></div>
        {selected ? (
          <div className="preview-controls">
            <div className="preview-tabs" role="tablist" aria-label="预览来源">
              <button aria-selected={previewMode === "generated"} onClick={() => setPreviewMode("generated")} role="tab" type="button">生成结果 {selected.results.length}</button>
              <button aria-selected={previewMode === "source"} onClick={() => setPreviewMode("source")} role="tab" type="button">参考素材 {sourceAssets.length}</button>
            </div>
            <div className="preview-actions-menu" ref={previewActionsRef}>
              <button aria-controls="prompt-preview-actions" aria-expanded={previewActionsOpen} aria-haspopup="menu" aria-label="更多预览操作" className="preview-actions-trigger" onClick={togglePreviewActions} onKeyDown={handlePreviewActionsTriggerKeyDown} ref={previewActionsTriggerRef} type="button">
                <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" /></svg>
              </button>
              <div className="preview-actions-list" hidden={!previewActionsOpen} id="prompt-preview-actions" onKeyDown={handlePreviewActionsKeyDown} role="menu">
                {previewActionKeys.includes("save-digital-asset") && activeResult ? <SaveAsDigitalAssetDialog defaultName={selected.title} defaultSummary={activeResult.action || selected.note} key={activeResult.id} menuItem referenceLabel={activeResult.action || "提示词生成结果"} source={{ type: "prompt-result", promptId: selected.id, resultId: activeResult.id }} /> : null}
                {previewActionKeys.includes("open-folder") ? <LocalOnly><button disabled={openingImageFolder} onClick={() => { closePreviewActions(); void openCurrentImageFolder(); }} role="menuitem" type="button">{openingImageFolder ? "打开中…" : "打开文件夹"}</button></LocalOnly> : null}
                <button disabled={uploadingImage} onClick={() => { closePreviewActions(); openUpload(previewMode); }} role="menuitem" type="button">{currentUploadCopy.button}</button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className={`preview-media-stage ${imageOverlayHostClassName}`}>
        {loading ? <p className="state">正在读取…</p> : error && !selected ? <p className="state">{error}</p> : previewMode === "source" && canExpandPromptPreview(activeSourceAsset?.kind) ? (
          <figure className="source-media"><span>{activeSourceLabel}</span><ImageCarousel activeId={activeSourceAsset.id} ariaLabel="参考图片列表" items={sourcePreviewImages} onActiveChange={setActiveSourceAssetId} onActivate={(id) => setPreviewImage({ items: sourcePreviewImages, activeId: id, mode: "source" })} variant="preview" /></figure>
        ) : previewMode === "source" && activeSourceAsset?.kind === "video" ? (
          <figure className={`source-media ${previewSlideDirection ? promptPreviewSlideClass(previewSlideDirection) : ""}`} key={activeSourceAsset.id}><span>{activeSourceLabel}</span><video className="result-media" controls poster={activeSourceAsset.posterUrl || undefined}><source src={`/api/assets/${activeSourceAsset.id}/file`} /></video></figure>
        ) : previewMode === "generated" && canExpandPromptPreview(activeResult?.kind) ? (
          <ImageCarousel activeId={activeResult.id} ariaLabel="生成图片列表" items={generatedPreviewImages} onActiveChange={setActiveResultId} onActivate={(id) => setPreviewImage({ items: generatedPreviewImages, activeId: id, mode: "generated" })} variant="preview" />
        ) : selected && previewMode === "generated" && activeResult?.kind === "video" ? (
          <video className={`result-media ${previewSlideDirection ? promptPreviewSlideClass(previewSlideDirection) : ""}`} key={activeResult.id} controls poster={activeResult.posterUrl}><source src={promptResultMediaUrl(selected.id, activeResult)} /></video>
        ) : (
          <div className="result-empty">
            <strong>{previewMode === "source" ? "参考素材会显示在这里" : draft.mediaType === "video" ? "视频结果会显示在这里" : "图片结果会显示在这里"}</strong>
            <p>{previewMode === "source" ? "可上传图片手动关联，或在来源网页通过 Yingzao 扩展下载图片、视频后自动关联。" : "可上传正式结果，或由 Codex 和已接入的本地模型服务写入真实结果。"}</p>
          </div>
        )}
        {showPreviewNavigation ? <>
          <button aria-label="查看上一张预览" className="preview-media-nav" data-direction="previous" onClick={() => changePreview(-1)} type="button">‹</button>
          <button aria-label="查看下一张预览" className="preview-media-nav" data-direction="next" onClick={() => changePreview(1)} type="button">›</button>
        </> : null}
        {previewMode === "source" && activeSourceAsset?.kind === "image" ? <ImageOverlayActions><ImageOverlayAction aria-label="删除当前图片" disabled={deletingAssetId === activeSourceAsset.id} onClick={() => setConfirmationTarget("source-image")} tone="danger"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></ImageOverlayAction></ImageOverlayActions> : previewMode === "generated" && activeResult?.kind === "image" ? <ImageOverlayActions><ImageOverlayAction aria-label="删除当前生成图片" disabled={deletingResultId === activeResult.id} onClick={() => setConfirmationTarget("generated-image")} tone="danger"><svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg></ImageOverlayAction></ImageOverlayActions> : null}
      </div>

      {selected && previewMode === "source" && sourceAssets.length > 1 ? (
        <div className="result-strip" aria-label="参考素材列表">
          {sourceAssets.map((asset, index) => (
            <button aria-label={`查看第 ${index + 1} 个参考素材`} aria-pressed={asset.id === activeSourceAsset?.id} key={asset.id} onClick={() => setActiveSourceAssetId(asset.id)} type="button">
              {asset.kind === "image" ? <img alt="" src={`/api/assets/${asset.id}/file`} /> : asset.posterUrl ? <img alt="" src={asset.posterUrl} /> : <span>VID</span>}
            </button>
          ))}
        </div>
      ) : selected && previewMode === "generated" && selected.results.length > 1 ? (
        <div className="result-strip" aria-label="生成结果列表">
          {selected.results.map((result, index) => (
            <button aria-label={`查看第 ${index + 1} 个生成结果${result.action ? `：${result.action}` : ""}`} aria-pressed={result.id === activeResult?.id} key={result.id} onClick={() => setActiveResultId(result.id)} title={result.action} type="button">
              {result.kind === "image" ? <img alt="" src={promptResultMediaUrl(selected.id, result)} /> : result.posterUrl ? <img alt="" src={result.posterUrl} /> : <span>VID</span>}
            </button>
          ))}
        </div>
      ) : null}

      {selected ? (
        <dl className="result-meta">
          <div><dt>来源</dt><dd>{previewMode === "source" ? activeSourceAsset ? activeSourceLabel : "—" : activeResult ? promptResultSourceLabel(activeResult) : "—"}</dd></div>
          <div><dt>类型</dt><dd>{previewMode === "source" ? activeSourceAsset?.kind === "video" ? "视频" : "图片" : mediaLabel[draft.mediaType]}</dd></div>
          {previewMode === "generated" && activeResult?.action ? <div><dt>动作</dt><dd>{activeResult.action}</dd></div> : null}
          {previewMode === "source" && activeSourceAsset ? <><div><dt>尺寸</dt><dd>{activeSourceAsset.width && activeSourceAsset.height ? `${activeSourceAsset.width}×${activeSourceAsset.height}` : "未记录"}</dd></div><div><dt>文件</dt><dd>{activeSourceAsset.byteSize ? `${(activeSourceAsset.byteSize / 1024 / 1024).toFixed(1)} MB` : "—"}</dd></div></> : null}
        </dl>
      ) : null}
    </section>
  );
}
