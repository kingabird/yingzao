"use client";

import ImagePreviewDialog from "../components/image-preview-dialog";
import ConfirmationDialog from "@/app/components/confirmation-dialog";
import ImageUploadDialog from "./image-upload-dialog";
import PosePickerDialog from "./pose-picker-dialog";
import ArticleReaderDialog from "@/app/wechat/article-reader-dialog";
import ArticlePickerDialog from "./article-picker-dialog";
import type { usePromptDetail } from "./use-prompt-detail";

export default function PromptDetailDialogs({ controller }: { controller: ReturnType<typeof usePromptDetail>["dialogs"] }) {
  const {
    selected, confirmationTarget, deleting, deletingAssetId, deletingResultId, dialogUploadCopy,
    uploadDialogOpen, uploadingImage, previewImage, restoreSourceTextTriggerRef, setConfirmationTarget, deleteSelectedPrompt,
    deleteActiveGeneratedImage, deleteActiveSourceImage, closeUpload,
    uploadPromptImages, restoreSourceText, setActiveSourceAssetId, setActiveResultId, setPreviewImage,
    selectedArticle, articlePickerOpen, articleReaderOpen, articleReaderTriggerRef, setArticleReaderOpen,
  } = controller;

  return <>
    <ConfirmationDialog
      confirmLabel={confirmationTarget === "restore-source-text" ? "恢复原文" : confirmationTarget === "prompt" ? "删除提示词" : confirmationTarget === "generated-image" ? "删除生成图片" : "删除图片"}
      description={confirmationTarget === "restore-source-text" ? "当前正向提示词会替换为只读保留的采集原文；采集原文和来源不会被修改。" : confirmationTarget === "prompt" ? `删除“${selected?.title ?? "这条提示词"}”后，提示词、版本记录、采集原文，以及关联的图片和视频素材都会被永久移除。` : confirmationTarget === "generated-image" ? "删除当前生成图片后，本地生成文件也会一并删除。" : "删除当前网页示例图片后，本地图片文件也会一并删除。"}
      mode={confirmationTarget === "restore-source-text" ? "neutral" : "danger"}
      onCancel={() => setConfirmationTarget(null)}
      onConfirm={confirmationTarget === "restore-source-text" ? restoreSourceText : confirmationTarget === "prompt" ? deleteSelectedPrompt : confirmationTarget === "generated-image" ? deleteActiveGeneratedImage : deleteActiveSourceImage}
      open={confirmationTarget !== null}
      pending={confirmationTarget === "prompt" ? deleting : confirmationTarget === "generated-image" ? Boolean(deletingResultId) : confirmationTarget === "restore-source-text" ? false : Boolean(deletingAssetId)}
      returnFocusRef={confirmationTarget === "restore-source-text" ? restoreSourceTextTriggerRef : undefined}
      title={confirmationTarget === "restore-source-text" ? "恢复采集原文？" : confirmationTarget === "prompt" ? "删除这条提示词？" : confirmationTarget === "generated-image" ? "删除当前生成图片？" : "删除当前图片？"}
    />
    <ImageUploadDialog
      copy={dialogUploadCopy}
      onClose={closeUpload}
      onUpload={uploadPromptImages}
      open={uploadDialogOpen}
      pending={uploadingImage}
    />
    <ImagePreviewDialog
      onActiveChange={(id) => {
        if (previewImage?.mode === "source") setActiveSourceAssetId(id);
        else setActiveResultId(id);
      }}
      onClose={() => setPreviewImage(null)}
      preview={previewImage}
    />
    <PosePickerDialog controller={controller.posePicker} />
    {articlePickerOpen ? <ArticlePickerDialog controller={controller.articlePicker} /> : null}
    <ArticleReaderDialog article={articleReaderOpen ? selectedArticle ?? null : null} onClose={() => setArticleReaderOpen(false)} returnFocusRef={articleReaderTriggerRef} />
  </>;
}
