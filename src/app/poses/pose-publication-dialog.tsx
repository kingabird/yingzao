"use client";
import { useEffect, useRef, useState } from "react";
import CloseButton from "@/app/components/close-button";
import DialogSurface from "@/app/components/dialog-surface";
import type { PoseAsset } from "@/lib/pose-assets";
import type { PosePublicationPlatform } from "@/lib/pose-publications";

import { handoffPublication, publicationPlatforms } from "@/lib/publication-bridge";
import { requestJson } from "@/lib/api-client";

export default function PosePublicationDialog({ pose, platform, onClose, returnFocusRef, onFeedback }: { pose: PoseAsset | null; platform: PosePublicationPlatform | null; onClose: () => void; returnFocusRef: React.RefObject<HTMLElement | null>; onFeedback: (value: { tone: "working" | "success" | "error"; message: string }) => void }) {
  const [selected, setSelected] = useState<string[]>(() => pose ? [pose.primaryVariantId || pose.variants[0]?.id].filter(Boolean) : []); const [pending, setPending] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);
  if (!pose || !platform) return null;
  const target = pose;
  const { label } = publicationPlatforms[platform];
  const targetPlatform = platform;
  async function publish() {
    if (!selected.length || pending) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPending(true);
    onFeedback({ tone: "working", message: `正在准备“${target.name}”并打开${label}…` });
    try {
      const body = await requestJson<{ publication: { id: string }; handoffToken: string }>(
        `/api/pose-assets/${encodeURIComponent(target.id)}/publications/${targetPlatform}`,
        { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ variantIds: selected }), signal: controller.signal },
        { fallbackMessage: "无法准备发布任务" },
      );
      if (!body.publication || !body.handoffToken) throw new Error("无法准备发布任务");
      await handoffPublication({ platform: targetPlatform, publicationId: body.publication.id, handoffToken: body.handoffToken, publicationSource: "pose", signal: controller.signal });
      onFeedback({ tone: "success", message: `已打开${label}并开始填充；请在平台页面检查后手动发布。` });
      onClose();
    } catch (error) {
      if (!controller.signal.aborted) onFeedback({ tone: "error", message: error instanceof Error ? error.message : `无法填充到${label}` });
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return <DialogSurface className="pose-publish-surface" describedBy="pose-publish-description" labelledBy="pose-publish-title" onRequestClose={() => !pending && onClose()} open returnFocusRef={returnFocusRef} size="wide">
    <section className="pose-publish-dialog">
      <header><div><p className="eyebrow">PUBLISH ACTION REFERENCE</p><h2 id="pose-publish-title">确认发布到{label}</h2></div><CloseButton aria-label={`关闭发布到${label}弹窗`} className="pose-publish-close" disabled={pending} onClick={onClose} /></header>
      <p id="pose-publish-description">选择本次发布使用的视觉版本。确认后将创建独立快照并填充到平台待发布页，不会点击最终发布按钮。</p>
      <fieldset>
        <legend><span>选择视觉版本</span><i aria-hidden="true" /><small>已选择 {selected.length} / {pose.variants.length} 张</small></legend>
        <div className="pose-publish-variants">{pose.variants.map((variant) => <label data-selected={selected.includes(variant.id)} key={variant.id}><input aria-label={`${pose.name} · ${variant.label}`} checked={selected.includes(variant.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, variant.id] : current.filter((id) => id !== variant.id))} type="checkbox" /><img alt={`${pose.name} · ${variant.label}`} src={`/api/pose-assets/${pose.id}/variants/${variant.id}/file`} /><span><strong>{variant.label}</strong><small>{variant.id === pose.primaryVariantId ? "主要参考" : "视觉版本"}</small></span></label>)}</div>
      </fieldset>
      <footer><button className="pose-publish-secondary" disabled={pending} onClick={onClose} type="button">取消</button><button className="pose-primary" disabled={pending || !selected.length} onClick={() => void publish()} type="button">{pending ? "正在填充…" : `确认并填充到${label}`}</button></footer>
    </section>
  </DialogSurface>;
}
