"use client";

import { type RefObject, useId, useState } from "react";
import CloseButton from "@/app/components/close-button";
import DialogSurface from "@/app/components/dialog-surface";
import MultiImageDropzone from "@/app/components/multi-image-dropzone";

export default function ArticleImagePickerDialog({
  initialFiles,
  onCancel,
  onConfirm,
  returnFocusRef,
}: {
  initialFiles: File[];
  onCancel: () => void;
  onConfirm: (files: File[]) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const [selectedFiles, setSelectedFiles] = useState<File[]>(initialFiles);

  return (
    <DialogSurface className="article-image-picker-dialog" describedBy={descriptionId} labelledBy={titleId} onRequestClose={onCancel} open returnFocusRef={returnFocusRef}>
      <CloseButton aria-label="关闭图片上传窗口" className="article-image-picker-close" onClick={onCancel} />
      <div className="article-image-picker-heading">
        <p className="eyebrow">ARTICLE IMAGES</p>
        <h2 id={titleId}>添加文章图片</h2>
        <p id={descriptionId}>拖入或选择多张图片，确认后将在保存文章时一并上传。</p>
      </div>
      <MultiImageDropzone files={selectedFiles} onFilesChange={setSelectedFiles} />
      <footer className="article-image-picker-actions">
        <button onClick={onCancel} type="button">取消</button>
        <button className="article-primary-action" disabled={!selectedFiles.length} onClick={() => onConfirm(selectedFiles)} type="button">
          {selectedFiles.length ? `确认 ${selectedFiles.length} 张` : "确认选择"}
        </button>
      </footer>
    </DialogSurface>
  );
}
