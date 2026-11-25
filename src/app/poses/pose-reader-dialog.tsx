"use client";

import LocalOnly from "@/app/components/local-features";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import CloseButton from "@/app/components/close-button";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import DialogSurface from "@/app/components/dialog-surface";
import ImageCarousel from "@/app/components/image-carousel";
import { requestJson } from "@/lib/api-client";
import type { PoseAsset, PoseVariantRole } from "@/lib/pose-assets";
import { POSE_REVIEW_NOTE_LIMIT, POSE_REVIEW_STATUSES, posePromptDraftHref, poseReviewLabels, readPoseReview } from "@/lib/pose-review";
import { resolveAdjacentImageIndex } from "@/lib/prompt-preview";
import PoseReviewVisuals from "./pose-review-visuals";
import { usePoseReview } from "./use-pose-review";

const roleLabels: Record<PoseVariantRole, string> = { original: "原始参考", neutral: "中性人体模型", openpose: "OpenPose 骨架", "contact-depth": "接触 / 深度图", fused: "融合参考", "reference-generated": "参考生成" };

type PoseReaderDialogProps = {
  pose: PoseAsset;
  onClose: () => void;
  onSaved?: (pose: PoseAsset) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export default function PoseReaderDialog({ pose: initialPose, onClose, onSaved, returnFocusRef }: PoseReaderDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const noteId = useId();
  const review = usePoseReview(initialPose, onSaved);
  const { pose, drafts, pending, feedback, dirty } = review;
  const variants = pose.variants;
  const primary = variants.find((variant) => variant.id === pose.primaryVariantId) || variants[0];
  const [activeVariantId, setActiveVariantId] = useState(primary?.id ?? "");
  const [reviewMode, setReviewMode] = useState(false);
  const [pinnedId, setPinnedId] = useState("");
  const [openingFolder, setOpeningFolder] = useState(false);
  const [folderFeedback, setFolderFeedback] = useState<{ variantId: string; message: string; error: boolean } | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<string | null>(null);
  const [overwriteId, setOverwriteId] = useState("");
  const allowLeave = useRef(false);
  const modeButtonRef = useRef<HTMLButtonElement>(null);
  const previousMode = useRef(reviewMode);
  const pinned = variants.find((variant) => variant.id === pinnedId);
  const activeVariant = variants.find((variant) => variant.id === activeVariantId) || primary;
  const draft = activeVariant ? drafts[activeVariant.id] : undefined;
  const currentReview = draft ?? readPoseReview(activeVariant);
  const savedReview = readPoseReview(activeVariant);
  const activeIndex = variants.findIndex((variant) => variant.id === activeVariant?.id);
  const carouselItems = variants.map((variant, index) => ({
    id: variant.id,
    src: `/api/pose-assets/${encodeURIComponent(pose.id)}/variants/${encodeURIComponent(variant.id)}/file`,
    alt: `${pose.name} · ${variant.label}，第 ${index + 1} 张`,
  }));

  useEffect(() => {
    if (previousMode.current === reviewMode) return;
    previousMode.current = reviewMode;
    const frame = window.requestAnimationFrame(() => modeButtonRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [reviewMode]);

  function requestClose() {
    if (pending) return;
    if (dirty) setLeaveTarget("close");
    else onClose();
  }

  useEffect(() => {
    if (!dirty && !pending) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      if (allowLeave.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, pending]);

  async function openImageFolder() {
    if (!activeVariant || openingFolder) return;
    const variantId = activeVariant.id;
    setOpeningFolder(true);
    setFolderFeedback(null);
    try {
      await requestJson<{ revealed: boolean }>(`/api/pose-assets/${encodeURIComponent(pose.id)}/variants/${encodeURIComponent(variantId)}/reveal-image`, { method: "POST" }, { fallbackMessage: "无法打开图片所在文件夹" });
      setFolderFeedback({ variantId, message: "已在 Finder 中显示当前图片", error: false });
    } catch (error) {
      setFolderFeedback({ variantId, message: error instanceof Error ? error.message : "无法打开图片所在文件夹", error: true });
    } finally {
      setOpeningFolder(false);
    }
  }

  const changeImage = useCallback((direction: -1 | 1) => {
    const candidates = variants.filter((variant) => variant.id !== pinned?.id);
    if (!candidates.length) return;
    setActiveVariantId((currentId) => {
      const currentIndex = candidates.findIndex((variant) => variant.id === currentId);
      return candidates[resolveAdjacentImageIndex(candidates.length, Math.max(0, currentIndex), direction)].id;
    });
  }, [variants, pinned?.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (leaveTarget || overwriteId || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable], [data-zoom='actual']")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        changeImage(event.key === "ArrowLeft" ? -1 : 1);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [changeImage, leaveTarget, overwriteId]);

  function toggleCompare() {
    if (pinned) { setPinnedId(""); return; }
    if (!activeVariant || variants.length < 2) return;
    setPinnedId(activeVariant.id);
    setActiveVariantId(variants.find((variant) => variant.id !== activeVariant.id)!.id);
  }

  const folderButton = <LocalOnly><button aria-label="打开图片所在文件夹" className="reader-action-button pose-reader-folder-button" disabled={openingFolder} onClick={() => void openImageFolder()} type="button">{openingFolder ? "打开中…" : "打开所在文件夹"}</button></LocalOnly>;
  const folderMessage = folderFeedback && folderFeedback.variantId === activeVariant?.id ? <p className="pose-reader-folder-feedback" data-error={folderFeedback.error} role={folderFeedback.error ? "alert" : "status"}>{folderFeedback.message}</p> : null;

  return <>
    <DialogSurface className={`pose-reader-dialog${reviewMode ? " pose-reader-dialog--review" : ""}`} describedBy={descriptionId} dismissible={!reviewMode && !dirty && !pending} labelledBy={titleId} onRequestClose={requestClose} open returnFocusRef={returnFocusRef} size="wide">
      {reviewMode ? <header className="pose-review-header">
        <div><p className="eyebrow">动作审片 · {variants.length} 张</p><h2 id={titleId}>{pose.name}</h2></div>
        <CloseButton aria-label="关闭动作查看" className="reader-action-button pose-dialog-close" disabled={pending} onClick={requestClose} />
      </header> : null}
      {reviewMode && activeVariant ? <PoseReviewVisuals active={activeVariant} drafts={drafts} onCompare={toggleCompare} onPin={() => { setPinnedId(activeVariant.id); setActiveVariantId(pinned!.id); }} onSelect={setActiveVariantId} onStep={changeImage} pinned={pinned} pose={pose} /> : <section aria-label="动作参考图" className="pose-reader-gallery">
        {activeVariant ? <>
          <ImageCarousel activeId={activeVariant.id} ariaLabel="动作图片轮播" items={carouselItems} onActiveChange={setActiveVariantId} variant="preview" />
          {variants.length > 1 ? <>
            <button aria-label="查看上一张动作图片" className="pose-reader-nav" data-direction="previous" onClick={() => changeImage(-1)} type="button">‹</button>
            <button aria-label="查看下一张动作图片" className="pose-reader-nav" data-direction="next" onClick={() => changeImage(1)} type="button">›</button>
          </> : null}
        </> : <div className="pose-placeholder">尚未上传动作图片</div>}
      </section>}
      <section className="pose-reader-copy">
        {!reviewMode ? <>
          <CloseButton aria-label="关闭动作查看" className="reader-action-button pose-dialog-close" disabled={pending} onClick={requestClose} />
          <p className="eyebrow">ACTION RECORD · R{String(pose.revision).padStart(2, "0")}</p>
          <h2 id={titleId}>{pose.name}</h2>
        </> : null}
        <p className="pose-reader-summary" id={descriptionId}>{pose.summary || "动作参考独立于人物身份、服装和场景。"}</p>
        {!reviewMode && pose.tags.length ? <div className="pose-tag-row">{pose.tags.map((tag) => <span key={tag}>{tag}</span>)}</div> : null}
        <dl className="pose-reader-meta">
          <div><dt>当前图片</dt><dd>{activeVariant?.label || "尚未上传"}</dd></div>
          {activeVariant ? <div><dt>参考类型</dt><dd>{roleLabels[activeVariant.role]}{activeVariant.id === pose.primaryVariantId ? " · 主要参考" : ""}</dd></div> : null}
          {!reviewMode ? <>
            <div><dt>视觉版本</dt><dd>{variants.length ? `第 ${activeIndex + 1} / ${variants.length} 张` : "0 张"}</dd></div>
            <div><dt>状态</dt><dd>{pose.status === "active" ? "可用于提示词" : "已归档"}</dd></div>
          </> : null}
        </dl>
        {activeVariant ? <>
          <div className="pose-reader-mode-actions">
            <button aria-pressed={reviewMode} className="reader-action-button pose-reader-mode-button" disabled={pending} onClick={() => { setPinnedId(""); setReviewMode(!reviewMode); }} ref={modeButtonRef} type="button">{reviewMode ? "返回查看" : "审片"}</button>
            {!reviewMode ? folderButton : null}
            {!reviewMode && dirty ? <span>有未保存的审片记录</span> : null}
            {!reviewMode ? folderMessage : null}
          </div>
          {reviewMode ? <form className="pose-review-form" onSubmit={(event) => { event.preventDefault(); void review.saveReview(activeVariant.id); }}>
            <fieldset disabled={pending || pose.status === "archived"}>
              <legend>审片标记</legend>
              <div className="pose-review-statuses">{POSE_REVIEW_STATUSES.map((status) => <button aria-pressed={currentReview.status === status} className="reader-action-button" data-status={status} key={status} onClick={() => review.changeReview(activeVariant.id, { status })} type="button">{poseReviewLabels[status]}</button>)}</div>
              <label htmlFor={noteId}>这张图片的备注</label>
              <textarea id={noteId} maxLength={POSE_REVIEW_NOTE_LIMIT} onChange={(event) => review.changeReview(activeVariant.id, { note: event.target.value })} placeholder="例如：脚部接触自然；下次调整右手支撑。" rows={4} value={currentReview.note} />
            </fieldset>
            <p className="pose-review-hint">{pose.status === "archived" ? "已归档动作仅可查看审片记录" : "入选标记不会改变主要参考。切换图片会保留未保存的备注。"}</p>
            {draft?.conflict ? <div className="pose-review-conflict"><p>最新记录：{poseReviewLabels[savedReview.status]} · {savedReview.note || "无备注"}</p><button className="reader-action-button" disabled={pending} onClick={() => review.discardDraft(activeVariant.id)} type="button">采用最新记录</button><button className="reader-action-button" disabled={pending || pose.status === "archived"} onClick={() => setOverwriteId(activeVariant.id)} type="button">保存我的记录…</button></div> : null}
            <div className="pose-review-save"><button className="reader-action-button reader-action-button--primary" disabled={!draft || pending || draft.conflict || pose.status === "archived"} type="submit">{pending ? "处理中…" : "保存审片记录"}</button>{draft ? <span>当前图片未保存</span> : null}</div>
            {feedback?.variantId === activeVariant.id ? <p className="pose-review-feedback" data-error={feedback.error} role={feedback.error ? "alert" : "status"}>{feedback.message}</p> : null}
            {feedback?.variantId === activeVariant.id && feedback.stale ? <button className="reader-action-button" disabled={pending} onClick={() => void review.reloadPose(activeVariant.id)} type="button">载入最新记录并保留草稿</button> : null}
          </form> : null}
          {reviewMode ? <div className="pose-review-reuse">
            {pose.status === "active" ? <Link aria-disabled={pending} className="reader-action-button" href={posePromptDraftHref(pose.id, activeVariant.id)} onClick={(event) => { if (pending || dirty) { event.preventDefault(); if (!pending) setLeaveTarget(posePromptDraftHref(pose.id, activeVariant.id)); } }}>用此动作创建提示词 <span aria-hidden="true">↗</span></Link> : null}
            {pose.status === "active" ? <p>带入当前图片，保存后才加入提示词库。</p> : null}
            {folderButton}
            {folderMessage}
          </div> : null}
        </> : null}
      </section>
    </DialogSurface>
    <ConfirmationDialog confirmLabel="放弃未保存内容" description="尚有图片的审片标记或备注未保存。返回后可继续编辑并逐图保存。" mode="neutral" onCancel={() => setLeaveTarget(null)} onConfirm={() => { allowLeave.current = true; if (leaveTarget === "close") onClose(); else if (leaveTarget) window.location.assign(leaveTarget); }} open={Boolean(leaveTarget)} title="离开审片？" />
    <ConfirmationDialog confirmLabel="保存我的记录" description="将使用当前草稿替换这张图片的最新审片标记和备注。其他图片不受影响。" mode="neutral" onCancel={() => setOverwriteId("")} onConfirm={() => { const id = overwriteId; setOverwriteId(""); void review.saveReview(id, true); }} open={Boolean(overwriteId)} title="覆盖这张图片的最新记录？" />
  </>;
}
