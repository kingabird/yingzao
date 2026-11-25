"use client";

import { useEffect, useState } from "react";
import { listArticleRecords } from "@/lib/article-client-api";
import { updatePromptArticleLink } from "@/lib/prompt-client-api";
import type { Article } from "@/lib/articles";
import type { PoseAsset } from "@/lib/pose-assets";
import type { PromptDocumentState, PromptFeedback } from "./prompt-detail-types";
import type { usePromptDialogs } from "./use-prompt-dialogs";
type AssociationOptions = PromptDocumentState & PromptFeedback & { poses: PoseAsset[] } & Pick<ReturnType<typeof usePromptDialogs>, "setPosePickerOpen" | "setArticlePickerOpen" | "setArticleReaderOpen">;

export function usePromptAssociations({ selected, draft, poses, setSelected, setDraft, setMessage, setError, setPosePickerOpen, setArticlePickerOpen, setArticleReaderOpen }: AssociationOptions) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [linkingArticle, setLinkingArticle] = useState(false);
  const [articleLibraryError, setArticleLibraryError] = useState("");

  useEffect(() => {
    let cancelled = false;
    listArticleRecords()
      .then((nextArticles) => { if (!cancelled) setArticles(nextArticles); })
      .catch((reason) => { if (!cancelled) setArticleLibraryError(reason instanceof Error ? reason.message : "无法读取文章资料库"); });
    return () => { cancelled = true; };
  }, []);

  const selectedPoseReference = draft.generation.kind === "image" ? draft.generation.settings.poseReference : undefined;

  const selectedPose = selectedPoseReference ? poses.find((pose) => pose.id === selectedPoseReference.poseId) : undefined;

  const selectedPoseVariant = selectedPose?.variants.find((variant) => variant.id === selectedPoseReference?.variantId);

  const selectedArticle = articles.find((article) => article.id === draft.articleId);

  function selectPose(poseId: string, variantId: string) {
    setDraft((current) => current.generation.kind === "image" ? {
      ...current,
      generation: { ...current.generation, settings: { ...current.generation.settings, poseReference: { poseId, variantId } } },
    } : current);
    setPosePickerOpen(false);
    setMessage("已选择动作控制；保存后生成时会传入对应视觉参考");
    setError("");
  }

  function clearPose() {
    setDraft((current) => {
      if (current.generation.kind !== "image") return current;
      const settings = { ...current.generation.settings };
      delete settings.poseReference;
      return { ...current, generation: { ...current.generation, settings } };
    });
    setMessage("已移除动作控制");
  }

  async function linkArticle(articleId: string | undefined) {
    if (!selected) {
      setError("请先保存提示词，再关联文章");
      return;
    }
    setLinkingArticle(true);
    setError("");
    setMessage("");
    try {
      const body = await updatePromptArticleLink(selected.id, articleId);
      setSelected(body);
      setDraft((current) => ({ ...current, articleId: body.articleId }));
      setArticlePickerOpen(false);
      if (!articleId) setArticleReaderOpen(false);
      setMessage(articleId ? "已关联文章" : "已移除文章关联");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : articleId ? "无法关联文章" : "无法移除文章关联");
    } finally {
      setLinkingArticle(false);
    }
  }

  return {
    articles, linkingArticle, articleLibraryError, selectedPose, selectedPoseVariant, selectedArticle, selectPose, clearPose, linkArticle,
  };
}
