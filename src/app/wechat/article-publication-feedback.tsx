"use client";

import CloseButton from "@/app/components/close-button";
import type { ArticlePublicationFeedbackState } from "./use-xiaohongshu-publication";

export default function ArticlePublicationFeedback({
  feedback,
  onClose,
  platformLabel = "发布",
}: {
  feedback: ArticlePublicationFeedbackState | null;
  onClose: () => void;
  platformLabel?: string;
}) {
  if (!feedback) return null;
  return (
    <div aria-live="polite" className="wechat-publish-feedback" data-tone={feedback.tone} role={feedback.tone === "error" ? "alert" : "status"}>
      <span aria-hidden="true" />
      <p>{feedback.message}</p>
      <CloseButton aria-label={`关闭${platformLabel}状态`} onClick={onClose} />
    </div>
  );
}
