"use client";

import {
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  useId,
  useRef,
  useState,
} from "react";
import CloseButton from "@/app/components/close-button";
import styles from "./multi-image-dropzone.module.css";

const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const defaultMaxBytes = 20 * 1024 * 1024;

type MultiImageDropzoneProps = {
  disabled?: boolean;
  files: File[];
  maxBytes?: number;
  onFilesChange: (files: File[]) => void;
};

function displayFileSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(bytes >= 1024 * 1024 ? 1 : 2)} MB`;
}

function uniqueFiles(files: File[]) {
  const seen = new Set<string>();
  return files.filter((file) => {
    const key = `${file.name}:${file.size}:${file.lastModified}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function MultiImageDropzone({
  disabled = false,
  files,
  maxBytes = defaultMaxBytes,
  onFilesChange,
}: MultiImageDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  function addFiles(nextFiles: File[]) {
    const accepted = nextFiles.filter(
      (file) => acceptedImageTypes.has(file.type) && file.size > 0 && file.size <= maxBytes,
    );
    onFilesChange(uniqueFiles([...files, ...accepted]));
    if (accepted.length === nextFiles.length) {
      setError("");
    } else {
      setError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片，且单张不能超过 20 MB。");
    }
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled) addFiles(Array.from(event.dataTransfer.files));
  }

  function openFilePicker() {
    if (!disabled) inputRef.current?.click();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  }

  return (
    <>
      <input
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        aria-label="选择要上传的图片"
        className={styles.input}
        disabled={disabled}
        multiple
        onChange={selectFiles}
        ref={inputRef}
        type="file"
      />
      <div
        aria-describedby={error ? errorId : undefined}
        aria-disabled={disabled}
        aria-label="图片上传区域"
        className={styles.dropzone}
        data-dragging={dragging}
        onClick={openFilePicker}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDrop={dropFiles}
        onKeyDown={handleKeyDown}
        role="button"
        tabIndex={disabled ? -1 : 0}
      >
        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
          <path
            d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.7"
          />
        </svg>
        <strong>拖放多张图片到这里</strong>
        <span>或点击选择 · 支持多选 · 最多 20 MB / 张</span>
      </div>
      {files.length ? (
        <ul aria-label="待上传图片" className={styles.files}>
          {files.map((file) => (
            <li key={`${file.name}:${file.size}:${file.lastModified}`}>
              <span>
                <strong>{file.name}</strong>
                <small>{displayFileSize(file.size)}</small>
              </span>
              <CloseButton
                aria-label={`移除 ${file.name}`}
                disabled={disabled}
                onClick={() => onFilesChange(files.filter((item) => item !== file))}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className={styles.error} id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
