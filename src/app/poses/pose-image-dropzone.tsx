"use client";

import { type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, useRef, useState } from "react";
import CloseButton from "@/app/components/close-button";

const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const maxImageBytes = 20 * 1024 * 1024;

function displayFileSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(bytes >= 1024 * 1024 ? 1 : 2)} MB`;
}

export default function PoseImageDropzone({ disabled = false, file, onError, onFileChange }: {
  disabled?: boolean;
  file: File | null;
  onError: (message: string) => void;
  onFileChange: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function chooseFile(candidate?: File) {
    if (!candidate) return;
    if (!acceptedImageTypes.has(candidate.type) || !candidate.size || candidate.size > maxImageBytes) {
      onFileChange(null);
      onError("仅支持不超过 20 MB 的 JPEG、PNG、WebP、GIF 或 AVIF 图片。");
      return;
    }
    onFileChange(candidate);
    onError("");
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
    event.target.value = "";
  }

  function dropFile(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) chooseFile(event.dataTransfer.files[0]);
  }

  function openFilePicker() {
    if (!disabled) inputRef.current?.click();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  }

  return <div className="pose-dropzone-field">
    <input accept="image/jpeg,image/png,image/webp,image/gif,image/avif" aria-label="选择动作图片" className="pose-dropzone-input" disabled={disabled} onChange={selectFile} ref={inputRef} type="file" />
    <div aria-label="动作图片上传区域" className="pose-dropzone" data-dragging={dragging} data-disabled={disabled || undefined} onClick={openFilePicker} onDragEnter={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }} onDragOver={(event) => event.preventDefault()} onDrop={dropFile} onKeyDown={handleKeyDown} role="button" tabIndex={disabled ? -1 : 0}>
      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg>
      <strong>{file ? "更换动作图片" : "拖放图片到这里"}</strong>
      <span>或点击选择 · 最多 20 MB</span>
    </div>
    {file ? <div className="pose-dropzone-file"><span><strong>{file.name}</strong><small>{displayFileSize(file.size)}</small></span><CloseButton aria-label={`移除 ${file.name}`} disabled={disabled} onClick={() => { onFileChange(null); onError(""); }} /></div> : null}
  </div>;
}
