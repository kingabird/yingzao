"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import { getArticlePublication, prepareDouyinPublication } from "@/lib/article-client-api";
import { transitionDouyinFillConfirmation, type DouyinFillConfirmationState } from "@/lib/article-view";
import { handoffPublication, waitForPublicationFill } from "@/lib/publication-bridge";
import type { Article } from "@/lib/articles";
import type { ArticlePublicationFeedbackState } from "./use-xiaohongshu-publication";

export default function useDouyinPublication(articles: Article[], returnFocusRef: RefObject<HTMLElement | null>) {
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);
  const [confirmation, setConfirmation] = useState<DouyinFillConfirmationState>(null);
  const [publishingArticleId, setPublishingArticleId] = useState("");
  const [feedback, setFeedback] = useState<ArticlePublicationFeedbackState | null>(null);
  const fillTarget = confirmation ? articles.find((article) => article.id === confirmation.articleId) || null : null;

  async function publish(article: Article) {
    if (article.status !== "completed" || !article.images.length || publishingArticleId) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setPublishingArticleId(article.id);
    setFeedback({ tone: "working", message: `正在准备“${article.title}”…` });
    try {
      const payload = await prepareDouyinPublication(article.id);
      controller.signal.throwIfAborted();
      setFeedback({ tone: "working", message: "正在打开抖音并自动填充…" });
      await handoffPublication({ platform: "douyin", publicationId: payload.publication.id, handoffToken: payload.handoffToken, signal: controller.signal });
      const publication = await waitForPublicationFill("douyin", () => getArticlePublication(payload.publication.id, fetch, controller.signal), controller.signal);
      if (publication.state === "failed") throw new Error(publication.error || "自动填充失败");
      setFeedback({ tone: "success", message: "已填充到抖音，请在打开的页面检查图片、标题和正文后手动发布。" });
    } catch (cause) {
      if (controller.signal.aborted) return;
      setFeedback({ tone: "error", message: cause instanceof Error ? cause.message : "无法填充到抖音" });
    } finally {
      if (!controller.signal.aborted) setPublishingArticleId("");
    }
  }

  function request(article: Article, returnFocusTarget: HTMLButtonElement) {
    returnFocusRef.current = returnFocusTarget;
    setConfirmation(transitionDouyinFillConfirmation(confirmation, { type: "request", article }).state);
  }

  function cancel() {
    setConfirmation(transitionDouyinFillConfirmation(confirmation, { type: "cancel" }).state);
  }

  function confirm() {
    const transition = transitionDouyinFillConfirmation(confirmation, { type: "confirm" });
    setConfirmation(transition.state);
    const article = articles.find((item) => item.id === transition.confirmedArticleId);
    if (article) void publish(article);
  }

  return {
    fillTarget,
    publishingArticleId,
    feedback,
    request,
    cancel,
    confirm,
    dismissFeedback: () => setFeedback(null),
  };
}
