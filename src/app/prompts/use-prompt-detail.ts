"use client";

import { useState } from "react";
import { usePromptDraft } from "./use-prompt-draft";
import { usePromptMediaState } from "./use-prompt-media-state";
import { usePromptMedia } from "./use-prompt-media";
import { usePromptAssociations } from "./use-prompt-associations";
import { usePromptDialogs } from "./use-prompt-dialogs";
import type { PromptDetailOptions } from "./prompt-detail-types";
export type { PromptConfirmationTarget } from "./prompt-detail-types";

export function usePromptDetail(options: PromptDetailOptions) {
  const [message, setMessage] = useState(options.poseSeed ? "已带入所选动作版本，尚未保存。人物、服装和场景可独立设置。" : "");
  const [error, setError] = useState("");
  const dialogs = usePromptDialogs();
  const mediaState = usePromptMediaState();
  const record = usePromptDraft({ ...options, setMessage, setError, initializeMedia: mediaState.initializeMedia, selectResult: mediaState.setActiveResultId, closeConfirmation: dialogs.closeConfirmation });
  const media = usePromptMedia({ selected: record.selected, draft: record.draft, setSelected: record.setSelected, setDraft: record.setDraft, setMessage, setError, state: mediaState, uploadTarget: dialogs.uploadTarget, closeConfirmation: dialogs.closeConfirmation });
  const associations = usePromptAssociations({ selected: record.selected, draft: record.draft, poses: record.poses, setSelected: record.setSelected, setDraft: record.setDraft, setMessage, setError, setPosePickerOpen: dialogs.setPosePickerOpen, setArticlePickerOpen: dialogs.setArticlePickerOpen, setArticleReaderOpen: dialogs.setArticleReaderOpen });

  const {
    selected, draft, poses, tagsInputValue, loading, saving, deleting, updatingFavorite, promptLanguage,
    hasBothPromptLanguages, activePositive, activeNegative, isActionGroup, stylePresetLanguage, stylePresetCopy,
    setDraft, setPromptLanguage, setMediaType, changeTagsInput, restoreSourceText, toggleStylePreset, save,
    toggleFavorite, deleteSelectedPrompt,
  } = record;
  const {
    sourceAssets, previewMode, previewSlideDirection, setActiveResultId, setActiveSourceAssetId, setPreviewMode,
  } = mediaState;
  const {
    activeResult, activeSourceAsset, activeSourceLabel, activeActionPrompt, showPreviewNavigation,
    sourcePreviewImages, generatedPreviewImages, currentUploadCopy, dialogUploadCopy, previewActionKeys,
    deletingAssetId, deletingResultId, uploadingImage, openingImageFolder, updateActiveAction, changePreview,
    openCurrentImageFolder, uploadPromptImages, deleteActiveSourceImage, deleteActiveGeneratedImage,
  } = media;
  const {
    articles, linkingArticle, articleLibraryError, selectedPose, selectedPoseVariant, selectedArticle,
    selectPose, clearPose, linkArticle,
  } = associations;
  const {
    confirmationTarget, uploadDialogOpen, previewImage, posePickerOpen, articlePickerOpen, articleReaderOpen,
    restoreSourceTextTriggerRef, posePickerTriggerRef, articlePickerTriggerRef, articleReaderTriggerRef,
    setConfirmationTarget, openUpload, closeUpload, setPreviewImage, setPosePickerOpen, setArticlePickerOpen,
    setArticleReaderOpen,
  } = dialogs;

  function requestSourceTextRestore() { if (draft.sourceText) dialogs.setConfirmationTarget("restore-source-text"); }
  function copy() { return record.copy(media.activeActionPrompt, Boolean(associations.selectedPoseVariant)); }

  return {
    header: {
      selected, draft, loading, updatingFavorite, deleting, setDraft, toggleFavorite, setConfirmationTarget,
    },
    editor: {
      selected, draft, tagsInputValue, saving, previewMode, activeResult, activePositive, activeNegative,
      activeActionPrompt, isActionGroup, hasBothPromptLanguages, promptLanguage, stylePresetCopy,
      stylePresetLanguage, message, error, setDraft, setPromptLanguage, setMediaType, changeTagsInput,
      requestSourceTextRestore, restoreSourceTextTriggerRef, toggleStylePreset, updateActiveAction, selectedPose,
      selectedPoseVariant, posePickerTriggerRef, setPosePickerOpen, clearPose, selectedArticle,
      articlePickerTriggerRef, articleReaderTriggerRef, linkingArticle, setArticlePickerOpen,
      setArticleReaderOpen, linkArticle, copy, save,
    },
    preview: {
      selected, previewMode, sourceAssets, activeSourceAsset, activeResult, loading, error, activeSourceLabel,
      sourcePreviewImages, generatedPreviewImages, previewSlideDirection, showPreviewNavigation, deletingAssetId,
      deletingResultId, previewActionKeys, openingImageFolder, uploadingImage, currentUploadCopy, draft,
      setPreviewMode, setActiveSourceAssetId, setActiveResultId, setPreviewImage, setConfirmationTarget,
      changePreview, openCurrentImageFolder, openUpload,
    },
    dialogs: {
      selected, confirmationTarget, deleting, deletingAssetId, deletingResultId, dialogUploadCopy,
      uploadDialogOpen, uploadingImage, previewImage, restoreSourceTextTriggerRef, setConfirmationTarget,
      deleteSelectedPrompt, deleteActiveGeneratedImage, deleteActiveSourceImage, uploadPromptImages,
      restoreSourceText, setActiveSourceAssetId, setActiveResultId, setPreviewImage, selectedArticle,
      articlePickerOpen, articleReaderOpen, articleReaderTriggerRef, setArticleReaderOpen, closeUpload,
      posePicker: {
        poses, posePickerOpen, posePickerTriggerRef, selectedPoseVariant, setPosePickerOpen, selectPose,
      },
      articlePicker: {
        articles, articleLibraryError, articlePickerOpen, articlePickerTriggerRef, draft, linkingArticle,
        setArticlePickerOpen, linkArticle,
      },
    },
  };
}
