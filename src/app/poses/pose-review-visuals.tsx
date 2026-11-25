"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import type { PoseAsset, PoseVariant } from "@/lib/pose-assets";
import { poseReviewLabels, readPoseReview, type PoseReviewInput } from "@/lib/pose-review";

function imageUrl(poseId: string, variantId: string) {
  return `/api/pose-assets/${encodeURIComponent(poseId)}/variants/${encodeURIComponent(variantId)}/file`;
}

function ReviewImage({ pose, variant, baseline, actualSize, onStep }: { pose: PoseAsset; variant: PoseVariant; baseline?: boolean; actualSize: boolean; onStep?: (direction: -1 | 1) => void }) {
  const [failed, setFailed] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  return <figure className="pose-review-pane" aria-label={baseline ? "固定基准图" : "当前审片图片"}>
    <figcaption><span>{baseline ? "基准" : "当前"}</span><strong>{variant.label}</strong>{variant.id === pose.primaryVariantId ? <small>主要参考</small> : null}</figcaption>
    <div className="pose-review-image" data-zoom={actualSize ? "actual" : "fit"} tabIndex={0} aria-label={`${baseline ? "基准图" : "当前图片"}，${actualSize ? "100% 原图，可滚动查看" : "适合窗口"}`} onTouchStart={(event) => {
      const point = event.touches[0];
      touchStart.current = !actualSize && event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
    }} onTouchEnd={(event) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start || actualSize || !onStep) return;
      const point = event.changedTouches[0];
      const dx = point.clientX - start.x;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(point.clientY - start.y)) onStep(dx < 0 ? 1 : -1);
    }}>
      {failed ? <p role="alert">图片暂时无法读取，请检查文件是否存在。</p> : <>
        {/* Native dimensions preserve one source pixel per CSS pixel in 100% review mode. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={`${pose.name} · ${variant.label}`} draggable={false} onError={() => setFailed(true)} src={imageUrl(pose.id, variant.id)} />
      </>}
    </div>
  </figure>;
}

type Props = {
  pose: PoseAsset; active: PoseVariant; pinned?: PoseVariant;
  drafts: Record<string, PoseReviewInput>;
  onSelect: (id: string) => void; onCompare: () => void; onPin: () => void; onStep: (direction: -1 | 1) => void;
};

export default function PoseReviewVisuals({ pose, active, pinned, drafts, onSelect, onCompare, onPin, onStep }: Props) {
  const [actualSize, setActualSize] = useState(false);
  return <section aria-label="动作参考图" className="pose-reader-media">
    <div className="pose-review-toolbar">
      <button aria-pressed={Boolean(pinned)} className="reader-action-button" disabled={pose.variants.length < 2} onClick={onCompare} type="button">{pinned ? "退出双图对比" : "双图对比"}</button>
      {pinned ? <button className="reader-action-button" onClick={onPin} type="button">将当前图设为基准</button> : null}
      <button aria-pressed={actualSize} className="reader-action-button" onClick={() => setActualSize(!actualSize)} type="button">{actualSize ? "适合窗口" : "100% 原图"}</button>
    </div>
    <div className="pose-review-panes" data-compare={Boolean(pinned)}>
      {pinned ? <ReviewImage actualSize={actualSize} baseline key={`baseline-${pinned.id}`} pose={pose} variant={pinned} /> : null}
      <ReviewImage actualSize={actualSize} key={active.id} onStep={onStep} pose={pose} variant={active} />
    </div>
    <div className="pose-review-thumbnails" aria-label="选择审片图片">
      {pose.variants.map((variant, index) => {
        const status = (drafts[variant.id] ?? readPoseReview(variant)).status;
        const isBaseline = variant.id === pinned?.id;
        return <button aria-label={`查看第 ${index + 1} 张：${variant.label}，${poseReviewLabels[status]}${isBaseline ? "，对比基准" : ""}`} aria-pressed={variant.id === active.id} data-baseline={isBaseline} data-status={status} disabled={isBaseline} key={variant.id} onClick={() => onSelect(variant.id)} type="button">
          <Image alt="" height={64} sizes="72px" src={imageUrl(pose.id, variant.id)} width={72} />
          <span>{index + 1} · {isBaseline ? "基准" : poseReviewLabels[status]}{drafts[variant.id] ? " *" : ""}</span>
        </button>;
      })}
    </div>
  </section>;
}
