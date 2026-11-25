"use client";

/* eslint-disable @next/next/no-img-element -- article media is served by dynamic local API routes */

import { type RefObject, useRef, useState } from "react";
import CloseButton from "@/app/components/close-button";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import ImageOverlayActions, { ImageOverlayAction, imageOverlayHostClassName } from "@/app/components/image-overlay-actions";
import {
  createArticleRecord,
  deleteArticleImage,
  getArticleRecord,
  reorderArticleImagesRecord,
  updateArticleRecord,
  uploadArticleImages,
} from "@/lib/article-client-api";
import { createArticleEditorDraft } from "@/lib/article-editor-draft";
import { articleImageDragOffset, moveArticleImage } from "@/lib/article-client-state";
import type { Article, ArticleInput, ArticleType } from "@/lib/articles";
import ArticleImagePickerDialog from "./article-image-picker-dialog";

function articleImageUrl(articleId: string, imageId: string) {
  return `/api/articles/${encodeURIComponent(articleId)}/images/${encodeURIComponent(imageId)}/file`;
}

export default function ArticleEditor({
  article,
  initialType,
  onClose,
  onSaved,
  returnFocusRef,
}: {
  article: Article | null;
  initialType: ArticleType;
  onClose: () => void;
  onSaved: (article: Article) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const [draft, setDraft] = useState<ArticleInput>(() => createArticleEditorDraft(article, initialType));
  const [record, setRecord] = useState<Article | null>(article);
  const [images, setImages] = useState<Article["images"]>(() => article?.images ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [savingStatus, setSavingStatus] = useState<Article["status"] | null>(null);
  const [error, setError] = useState("");
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [deleteImageTarget, setDeleteImageTarget] = useState<Article["images"][number] | null>(null);
  const [draggedImageId, setDraggedImageId] = useState("");
  const [dropTargetImageId, setDropTargetImageId] = useState("");
  const [imageOrderStatus, setImageOrderStatus] = useState("");
  const imageDragRef = useRef<{ element: HTMLElement; imageId: string; pointerId: number; startX: number; startY: number } | null>(null);
  const dropTargetImageIdRef = useRef("");
  const addImagesButtonRef = useRef<HTMLButtonElement>(null);
  const deleteImageButtonRef = useRef<HTMLButtonElement>(null);

  function updateDraft(patch: Partial<ArticleInput>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function uploadImages(target: Article, selected: File[]) {
    if (!selected.length) return target;
    await uploadArticleImages(target.id, selected);
    const refreshed = await getArticleRecord(target.id);
    setFiles([]);
    return refreshed;
  }

  async function persistImageOrder(target: Article, desiredImages = images) {
    const targetIds = new Set(target.images.map((image) => image.id));
    const orderedIds = desiredImages.map((image) => image.id).filter((imageId) => targetIds.has(imageId));
    const orderedIdSet = new Set(orderedIds);
    target.images.forEach((image) => {
      if (!orderedIdSet.has(image.id)) orderedIds.push(image.id);
    });
    const unchanged = target.images.every((image, index) => image.id === orderedIds[index]);
    return unchanged ? target : reorderArticleImagesRecord(target.id, orderedIds);
  }

  async function save(status: Article["status"]) {
    setBusy(true);
    setSavingStatus(status);
    setError("");
    try {
      const pendingDraft: ArticleInput = { ...draft, status: "draft" };
      let next = record
        ? await updateArticleRecord(record.id, pendingDraft)
        : await createArticleRecord(pendingDraft);

      next = await uploadImages(next, files);
      next = await persistImageOrder(next);
      setRecord(next);
      setImages(next.images);
      onSaved(next);

      if (status === "completed") {
        next = await updateArticleRecord(next.id, { ...draft, status: "completed" });
        setRecord(next);
        onSaved(next);
      }

      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法保存文章");
    } finally {
      setSavingStatus(null);
      setBusy(false);
    }
  }

  async function removeImage() {
    if (!record || !deleteImageTarget || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await deleteArticleImage(record.id, deleteImageTarget.id);
      const reordered = await persistImageOrder(next, images.filter((image) => image.id !== deleteImageTarget.id));
      setRecord(reordered);
      setImages(reordered.images);
      setDeleteImageTarget(null);
      onSaved(reordered);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法删除图片");
    } finally {
      setBusy(false);
    }
  }

  function finishImageDrag() {
    imageDragRef.current?.element.style.removeProperty("--article-image-drag-x");
    imageDragRef.current?.element.style.removeProperty("--article-image-drag-y");
    imageDragRef.current = null;
    dropTargetImageIdRef.current = "";
    setDraggedImageId("");
    setDropTargetImageId("");
  }

  function imageIdUnderPointer(draggedId: string, clientX: number, clientY: number) {
    return document.elementsFromPoint(clientX, clientY)
      .map((element) => element.closest<HTMLElement>(".article-editor-image"))
      .find((element) => element?.dataset.imageId && element.dataset.imageId !== draggedId)
      ?.dataset.imageId ?? "";
  }

  function dropImage(imageId: string, targetImageId: string) {
    if (!imageId || imageId === targetImageId) {
      finishImageDrag();
      return;
    }
    const nextImages = moveArticleImage(images, imageId, targetImageId);
    const nextIndex = nextImages.findIndex((image) => image.id === imageId);
    setImages(nextImages);
    setImageOrderStatus(`已将图片移动到第 ${nextIndex + 1} 张`);
    finishImageDrag();
  }

  function moveImageWithKeyboard(imageId: string, direction: -1 | 1) {
    const currentIndex = images.findIndex((image) => image.id === imageId);
    const targetIndex = currentIndex + direction;
    const targetImage = images[targetIndex];
    if (currentIndex < 0 || !targetImage) return;
    const nextImages = moveArticleImage(images, imageId, targetImage.id);
    setImages(nextImages);
    setImageOrderStatus(`已将图片移动到第 ${targetIndex + 1} 张`);
  }

  const editorType = record?.type ?? draft.type;
  const editorTitle = record ? "编辑文章" : editorType === "carousel" ? "新建图文" : "新建文章";

  return (
    <>
      <DialogSurface
        className="article-editor-dialog"
        labelledBy="article-editor-title"
        onRequestClose={busy || deleteImageTarget || imagePickerOpen ? () => undefined : onClose}
        open
        returnFocusRef={returnFocusRef}
        size="wide"
      >
        <header className="article-editor-head">
          <div>
            <p className="eyebrow">{record ? "EDIT LOCAL CONTENT" : "NEW LOCAL CONTENT"}</p>
            <h2 id="article-editor-title">{editorTitle}</h2>
          </div>
          <CloseButton aria-label="关闭文章编辑" className="article-dialog-close" disabled={busy || Boolean(deleteImageTarget)} onClick={onClose} />
        </header>
        <div className="article-editor-fields">
          <label className="article-editor-wide">
            <span>标题 <b>*</b></span>
            <input data-dialog-initial-focus value={draft.title} onChange={(event) => updateDraft({ title: event.target.value })} />
          </label>
          <label className="article-editor-wide">
            <span>摘要</span>
            <input placeholder="列表中显示的一句话摘要" value={draft.summary} onChange={(event) => updateDraft({ summary: event.target.value })} />
          </label>
          <label className="article-editor-wide">
            <span>来源地址</span>
            <input inputMode="url" placeholder="https://github.com/... 或其它网页地址" type="url" value={draft.sourceUrl} onChange={(event) => updateDraft({ sourceUrl: event.target.value })} />
          </label>
          {editorType === "carousel" ? (
            <details className="article-editor-writing-prompt">
              <summary>
                <span>写作提示词</span>
                <small>供 AI 整理图文文案时参考</small>
              </summary>
              <div>
                <p>提示词独立保存，不会出现在轮播说明、阅读页或平台发布内容中。</p>
                <label>
                  <span className="sr-only">图文写作提示词</span>
                  <textarea
                    aria-label="图文写作提示词"
                    rows={18}
                    value={draft.writingPrompt ?? ""}
                    onChange={(event) => updateDraft({ writingPrompt: event.target.value })}
                  />
                </label>
              </div>
            </details>
          ) : null}
          {editorType === "article" ? (
            <label className="article-editor-wide">
              <span>正文</span>
              <textarea placeholder="段落之间空一行；图片会在正文后顺序显示。" rows={11} value={draft.body} onChange={(event) => updateDraft({ body: event.target.value })} />
            </label>
          ) : (
            <label className="article-editor-wide article-carousel-caption-field">
              <span>轮播说明</span>
              <textarea placeholder="写一段和这组图片一起阅读的文字。" rows={11} value={draft.caption} onChange={(event) => updateDraft({ caption: event.target.value })} />
            </label>
          )}
          <div className="article-editor-wide article-editor-upload">
            <div>
              <span>图片</span>
              <small>在独立窗口中拖入或选择多张图片；已上传图片可拖动排序，聚焦后也可用方向键移动。</small>
            </div>
            <button disabled={busy} onClick={() => setImagePickerOpen(true)} ref={addImagesButtonRef} type="button">
              {files.length ? "管理待上传图片" : "添加图片"}
            </button>
            {files.length ? <p>已选择 {files.length} 张，将在保存文章时上传。</p> : null}
          </div>
          {record && images.length ? (
            <div aria-describedby="article-image-order-help" aria-label="已上传图片排序" className="article-editor-images" role="list">
              <span className="sr-only" id="article-image-order-help">使用鼠标拖动图片调整顺序，或聚焦图片后按方向键移动。</span>
              {images.map((image, index) => (
                <figure
                  aria-label={`第 ${index + 1} 张图片，共 ${images.length} 张。按方向键调整顺序。`}
                  className={`article-editor-image ${imageOverlayHostClassName}`}
                  data-dragging={draggedImageId === image.id || undefined}
                  data-drop-target={dropTargetImageId === image.id && draggedImageId !== image.id || undefined}
                  data-image-id={image.id}
                  draggable={false}
                  key={image.id}
                  onPointerCancel={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                    finishImageDrag();
                  }}
                  onPointerDown={(event) => {
                    if (busy || event.button !== 0 || event.pointerType !== "mouse" || (event.target as Element).closest("button")) return;
                    event.preventDefault();
                    event.currentTarget.focus();
                    imageDragRef.current = {
                      element: event.currentTarget,
                      imageId: image.id,
                      pointerId: event.pointerId,
                      startX: event.clientX,
                      startY: event.clientY,
                    };
                    event.currentTarget.style.setProperty("--article-image-drag-x", "0px");
                    event.currentTarget.style.setProperty("--article-image-drag-y", "0px");
                    setDraggedImageId(image.id);
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const drag = imageDragRef.current;
                    if (!drag || drag.pointerId !== event.pointerId) return;
                    const offset = articleImageDragOffset(drag.startX, drag.startY, event.clientX, event.clientY);
                    drag.element.style.setProperty("--article-image-drag-x", `${offset.x}px`);
                    drag.element.style.setProperty("--article-image-drag-y", `${offset.y}px`);
                    const targetImageId = imageIdUnderPointer(drag.imageId, event.clientX, event.clientY);
                    if (targetImageId === dropTargetImageIdRef.current) return;
                    dropTargetImageIdRef.current = targetImageId;
                    setDropTargetImageId(targetImageId);
                    event.preventDefault();
                  }}
                  onPointerUp={(event) => {
                    const drag = imageDragRef.current;
                    if (!drag || drag.pointerId !== event.pointerId) return;
                    const targetImageId = imageIdUnderPointer(drag.imageId, event.clientX, event.clientY) || dropTargetImageIdRef.current;
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                    dropImage(drag.imageId, targetImageId);
                  }}
                  onKeyDown={(event) => {
                    if (busy) return;
                    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                      event.preventDefault();
                      moveImageWithKeyboard(image.id, -1);
                    }
                    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                      event.preventDefault();
                      moveImageWithKeyboard(image.id, 1);
                    }
                  }}
                  role="listitem"
                  tabIndex={busy ? -1 : 0}
                >
                  <span aria-hidden="true" className="article-editor-image-sequence">{index + 1}</span>
                  <img alt={`已上传图片 ${index + 1}`} draggable={false} src={articleImageUrl(record.id, image.id)} />
                  <ImageOverlayActions label={`第 ${index + 1} 张图片操作`}>
                    <ImageOverlayAction aria-label={`删除第 ${index + 1} 张图片`} disabled={busy} onClick={(event) => { deleteImageButtonRef.current = event.currentTarget; setDeleteImageTarget(image); }} tone="danger">
                      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M9 7l1-2h4l1 2m-9 0 1 13h10l1-13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
                    </ImageOverlayAction>
                  </ImageOverlayActions>
                </figure>
              ))}
            </div>
          ) : null}
          <p aria-live="polite" className="sr-only">{imageOrderStatus}</p>
        </div>
        {error ? <p className="article-editor-error" role="alert">{error}</p> : null}
        <footer className="article-editor-actions">
          <button disabled={busy} onClick={onClose} type="button">取消</button>
          <button className="article-editor-draft-action" disabled={busy} onClick={() => void save("draft")} type="button">
            {savingStatus === "draft" ? "保存中…" : "草稿"}
          </button>
          <button className="article-primary-action" disabled={busy} onClick={() => void save("completed")} type="button">
            {savingStatus === "completed" ? "保存中…" : "保存"}
          </button>
        </footer>
      </DialogSurface>
      {imagePickerOpen ? (
        <ArticleImagePickerDialog
          initialFiles={files}
          onCancel={() => setImagePickerOpen(false)}
          onConfirm={(selectedFiles) => {
            setFiles(selectedFiles);
            setImagePickerOpen(false);
          }}
          returnFocusRef={addImagesButtonRef}
        />
      ) : null}
      <ConfirmationDialog
        confirmLabel="删除图片"
        description={deleteImageTarget ? `将删除当前文章中的第 ${deleteImageTarget.sequence} 张专属图片副本；提示词结果、数字资产、创意项目和你最初上传的来源文件不会被修改。` : ""}
        onCancel={() => setDeleteImageTarget(null)}
        onConfirm={() => void removeImage()}
        open={Boolean(deleteImageTarget)}
        pending={busy}
        returnFocusRef={deleteImageButtonRef}
        title="删除这张文章图片？"
      />
    </>
  );
}
