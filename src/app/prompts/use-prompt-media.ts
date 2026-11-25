"use client";

import { useState } from "react";
import type { Asset } from "@/lib/assets";
import type { Prompt, PromptResult } from "@/lib/prompts";
import { deletePromptResult, deletePromptSourceAsset, revealPromptImage, uploadPromptResult, uploadPromptSourceAsset } from "@/lib/prompt-client-api";
import { mergeUploadedSourceAssets } from "@/lib/prompt-client-state";
import { promptPreviewActionKeys, promptResultMediaUrl, promptUploadCopy, resolveSourceAsset, type PromptPreviewMode } from "@/lib/prompt-assets";
import { removePreviewAsset, resolveAdjacentPreviewTransition, resolvePromptResult } from "@/lib/prompt-detail";
import { canExpandPromptPreview } from "@/lib/prompt-preview";
import type { PromptDocumentState, PromptFeedback } from "./prompt-detail-types";
import type { usePromptMediaState } from "./use-prompt-media-state";
type MediaOptions = PromptDocumentState & PromptFeedback & {
  state: ReturnType<typeof usePromptMediaState>;
  uploadTarget: PromptPreviewMode | null;
  closeConfirmation: () => void;
};

export function usePromptMedia({ selected, draft, setSelected, setDraft, setMessage, setError, state, uploadTarget, closeConfirmation }: MediaOptions) {
  const { activeResultId, sourceAssets, activeSourceAssetId, previewMode, previewSlideDirection, setActiveResultId, setSourceAssets, setActiveSourceAssetId, setPreviewMode, setPreviewSlideDirection } = state;
  const [deletingAssetId, setDeletingAssetId] = useState("");
  const [deletingResultId, setDeletingResultId] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [openingImageFolder, setOpeningImageFolder] = useState(false);

  const activeResult = selected ? resolvePromptResult(draft.results, activeResultId) : undefined;

  const activeSourceAsset = resolveSourceAsset(sourceAssets, activeSourceAssetId);

  const activeSourceLabel = activeSourceAsset?.captureId.startsWith("manual:") ? "手动关联" : "网页采集";

  const activeActionPrompt = previewMode === "generated" && activeResult ? activeResult.actionPrompt || activeResult.action || "" : "";

  const activePreviewId = previewMode === "source" ? activeSourceAsset?.id ?? activeSourceAssetId : activeResult?.id ?? activeResultId;

  const showPreviewNavigation = previewMode === "source" ? sourceAssets.length > 1 : (selected?.results.length ?? 0) > 1;

  const sourcePreviewImages = sourceAssets.filter((asset) => canExpandPromptPreview(asset.kind)).map((asset) => ({ id: asset.id, src: `/api/assets/${asset.id}/file`, alt: `${selected?.title} 的${asset.captureId.startsWith("manual:") ? "手动关联" : "网页示例"}` }));

  const generatedPreviewImages = (selected?.results ?? []).filter((result) => canExpandPromptPreview(result.kind)).map((result) => ({ id: result.id, src: promptResultMediaUrl(selected?.id ?? "", result), alt: `${selected?.title} 的生成图片` }));

  const imageFolderTarget = previewMode === "source"
    ? activeSourceAsset?.kind === "image" && activeSourceAsset.localFileName ? { assetId: activeSourceAsset.id } : undefined
    : selected && activeResult?.kind === "image" && activeResult.file ? { resultId: activeResult.id } : undefined;

  const currentUploadCopy = promptUploadCopy(previewMode);

  const dialogUploadCopy = promptUploadCopy(uploadTarget ?? previewMode);

  const previewActionKeys = promptPreviewActionKeys({
    canSaveAsDigitalAsset: previewMode === "generated" && activeResult?.kind === "image" && Boolean(activeResult.file),
    canOpenFolder: Boolean(imageFolderTarget),
  });

  function updateActiveAction(changes: Pick<PromptResult, "action" | "actionPrompt">) {
    if (!activeResult) return;
    setDraft((current) => ({
      ...current,
      results: current.results.map((result) => result.id === activeResult.id ? { ...result, ...changes } : result),
    }));
  }

  function changePreview(direction: -1 | 1) {
    if (previewMode === "source") {
      const next = resolveAdjacentPreviewTransition(sourceAssets, activePreviewId, direction);
      setPreviewSlideDirection(next.direction);
      setActiveSourceAssetId(next.id);
      return;
    }
    const next = resolveAdjacentPreviewTransition(selected?.results ?? [], activePreviewId, direction);
    setPreviewSlideDirection(next.direction);
    setActiveResultId(next.id);
  }

  async function openCurrentImageFolder() {
    if (!selected || !imageFolderTarget) return;
    setOpeningImageFolder(true);
    setError("");
    setMessage("");
    try {
      await revealPromptImage(selected.id, imageFolderTarget);
      setMessage("已在 Finder 中显示当前图片");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法打开图片所在文件夹");
    } finally {
      setOpeningImageFolder(false);
    }
  }

  async function uploadPromptImages(files: File[]) {
    if (!selected) return { success: false, error: "没有找到当前提示词" };
    if (!uploadTarget) return { success: false, error: "没有找到本次上传目标" };

    setUploadingImage(true);
    setError("");
    setMessage("");
    const target = uploadTarget;
    const uploadedAssets: Asset[] = [];
    const uploadedResults: PromptResult[] = [];
    let latestPrompt: Prompt | undefined;
    let currentFileName = "";

    function applyUploadedState() {
      if (target === "source" && uploadedAssets.length) {
        const next = mergeUploadedSourceAssets(sourceAssets, uploadedAssets);
        setSourceAssets(next.sourceAssets);
        setActiveSourceAssetId(next.activeSourceAssetId);
        setPreviewMode("source");
      }
      if (target === "generated" && uploadedResults.length && latestPrompt) {
        setSelected(latestPrompt);
        setDraft((current) => ({ ...current, results: latestPrompt?.results ?? current.results }));
        setActiveResultId(uploadedResults[0].id);
        setPreviewMode("generated");
      }
    }

    try {
      for (const file of files) {
        currentFileName = file.name;
        if (target === "generated") {
          const result = await uploadPromptResult(selected.id, file);
          latestPrompt = result.prompt;
          uploadedResults.push(result.result);
        } else {
          const result = await uploadPromptSourceAsset(selected.id, file);
          uploadedAssets.push(result.asset);
        }
      }
      applyUploadedState();
      const uploadedCount = target === "generated" ? uploadedResults.length : uploadedAssets.length;
      setMessage(target === "generated" ? `已保存 ${uploadedCount} 张正式结果，并标记为用户上传` : `已上传并关联 ${uploadedCount} 张参考图片`);
      return { success: true };
    } catch (reason) {
      applyUploadedState();
      const uploadedCount = target === "generated" ? uploadedResults.length : uploadedAssets.length;
      const detail = reason instanceof Error ? reason.message : "无法上传图片";
      return { success: false, error: uploadedCount ? `已成功上传 ${uploadedCount} 张；“${currentFileName}”上传失败：${detail}` : detail };
    } finally {
      setUploadingImage(false);
    }
  }

  async function deleteActiveSourceImage() {
    if (!activeSourceAsset || activeSourceAsset.kind !== "image") return;
    setDeletingAssetId(activeSourceAsset.id);
    setError("");
    try {
      await deletePromptSourceAsset(activeSourceAsset.id);
      const next = removePreviewAsset(sourceAssets, activeSourceAsset.id, activeSourceAsset.id);
      setSourceAssets(next.items);
      setActiveSourceAssetId(next.activeId);
      setMessage("已删除当前网页示例图片");
      closeConfirmation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法删除图片");
      closeConfirmation();
    } finally {
      setDeletingAssetId("");
    }
  }

  async function deleteActiveGeneratedImage() {
    if (!selected || !activeResult || activeResult.kind !== "image") return;
    setDeletingResultId(activeResult.id);
    setError("");
    try {
      const body = await deletePromptResult(selected.id, activeResult.id);
      const next = removePreviewAsset(body.results, activeResult.id, activeResult.id);
      setSelected(body);
      setDraft((current) => ({ ...current, results: body.results }));
      setActiveResultId(next.activeId);
      setMessage("已删除当前生成图片");
      closeConfirmation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "无法删除生成图片");
      closeConfirmation();
    } finally {
      setDeletingResultId("");
    }
  }

  return {
    activeResult, activeSourceAsset, activeSourceLabel, activeActionPrompt,
    previewSlideDirection, showPreviewNavigation, sourcePreviewImages, generatedPreviewImages, currentUploadCopy, dialogUploadCopy, previewActionKeys,
    deletingAssetId, deletingResultId, uploadingImage, openingImageFolder,
    updateActiveAction, changePreview, openCurrentImageFolder, uploadPromptImages, deleteActiveSourceImage, deleteActiveGeneratedImage,
  };
}
