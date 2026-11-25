"use client";

import { useCallback, useId, useState } from "react";
import CloseButton from "@/app/components/close-button";
import DialogSurface from "../components/dialog-surface";
import MultiImageDropzone from "../components/multi-image-dropzone";
import type { PromptUploadCopy } from "@/lib/prompt-assets";

type UploadResult = { success: boolean; error?: string };

type ImageUploadDialogProps = {
  copy: PromptUploadCopy;
  open: boolean;
  pending?: boolean;
  onClose: () => void;
  onUpload: (files: File[]) => Promise<UploadResult>;
};

export default function ImageUploadDialog({ copy, open, pending = false, onClose, onUpload }: ImageUploadDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");

  const dismiss = useCallback(() => {
    if (pending) return;
    setFiles([]);
    setError("");
    onClose();
  }, [onClose, pending]);

  async function submit() {
    if (!files.length || pending) return;
    const result = await onUpload(files);
    if (result.success) dismiss();
    else setError(result.error ?? "图片上传失败，请重试。");
  }

  return (
    <DialogSurface describedBy={descriptionId} labelledBy={titleId} onRequestClose={dismiss} open={open}>
      <CloseButton
        aria-label="关闭上传图片窗口"
        className="image-upload-close"
        data-dialog-initial-focus
        disabled={pending}
        onClick={dismiss}
      />
      <div className="image-upload-heading">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h2 id={titleId}>{copy.title}</h2>
        <p id={descriptionId}>{copy.description}</p>
      </div>
      <MultiImageDropzone
        disabled={pending}
        files={files}
        onFilesChange={(nextFiles) => {
          setFiles(nextFiles);
          setError("");
        }}
      />
      {error ? (
        <p className="image-upload-error" id="image-upload-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="image-upload-actions">
        <button disabled={pending} onClick={dismiss} type="button">
          取消
        </button>
        <button disabled={!files.length || pending} onClick={submit} type="button">
          {pending ? "上传中…" : `上传${files.length ? ` ${files.length} 张` : ""}`}
        </button>
      </div>
    </DialogSurface>
  );
}
