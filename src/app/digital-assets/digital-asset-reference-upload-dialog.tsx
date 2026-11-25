"use client";

import { type ChangeEvent, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type RefObject, useRef, useState } from "react";
import CloseButton from "@/app/components/close-button";
import { DialogActions, DialogHeader } from "@/app/components/dialog-chrome";
import DialogSurface from "@/app/components/dialog-surface";
import SelectMenu from "@/app/components/select-menu";
import { referenceCategoriesFor, type DigitalAssetKind } from "@/lib/digital-asset-schema";
import type { DigitalAssetOutfitGroup } from "@/lib/digital-assets";

const acceptedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
const maxImageBytes = 20 * 1024 * 1024;

type UploadResult = { success: boolean; error?: string; uploadedCount?: number; outfitGroupId?: string };
export type ReferenceUploadOptions = { label: string; role: string; sourceAssetId?: string; outfitGroupId?: string; newOutfitGroupName?: string };

type ReferenceUploadDialogProps = {
  kind: DigitalAssetKind;
  outfits?: Array<{ id: string; name: string }>;
  outfitGroups?: DigitalAssetOutfitGroup[];
  initialRole?: string;
  initialOutfitGroupId?: string;
  onClose: () => void;
  onUpload: (files: File[], options: ReferenceUploadOptions) => Promise<UploadResult>;
  open: boolean;
  pending: boolean;
  returnFocusRef: RefObject<HTMLElement | null>;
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

export default function DigitalAssetReferenceUploadDialog({ kind, outfits = [], outfitGroups = [], initialRole = "other", initialOutfitGroupId = "", onClose, onUpload, open, pending, returnFocusRef }: ReferenceUploadDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [label, setLabel] = useState("");
  const [role, setRole] = useState(initialRole);
  const [outfitGroupId, setOutfitGroupId] = useState(initialOutfitGroupId);
  const [newOutfitGroupName, setNewOutfitGroupName] = useState("");
  const [sourceAssetId, setSourceAssetId] = useState("");
  const [error, setError] = useState("");
  const categoryOptions = referenceCategoriesFor(kind).map((category) => ({ value: category.key, label: category.label }));
  const outfitOptions = [{ value: "", label: "未关联来源服饰" }, ...outfits.map((outfit) => ({ value: outfit.id, label: outfit.name }))];

  function reset() {
    setFiles([]);
    setDragging(false);
    setLabel("");
    setRole("other");
    setSourceAssetId("");
    setOutfitGroupId("");
    setNewOutfitGroupName("");
    setError("");
  }

  function dismiss() {
    if (pending) return;
    reset();
    onClose();
  }

  function addFiles(nextFiles: File[]) {
    const accepted = nextFiles.filter((file) => acceptedImageTypes.has(file.type) && file.size > 0 && file.size <= maxImageBytes);
    setFiles((current) => uniqueFiles([...current, ...accepted]));
    setError(accepted.length === nextFiles.length ? "" : "仅支持不超过 20 MB 的 JPEG、PNG、WebP、GIF 或 AVIF 图片。");
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    addFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!pending) addFiles(Array.from(event.dataTransfer.files));
  }

  function openFilePicker() {
    if (!pending) inputRef.current?.click();
  }

  function handleDropzoneKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openFilePicker();
    }
  }

  async function submit() {
    if (!files.length || pending) return;
    const isOutfit = kind === "character" && role === "outfit";
    if (isOutfit && outfitGroupId === "new" && !newOutfitGroupName.trim()) { setError("请填写穿搭名称"); return; }
    const result = await onUpload(files, { label, role,
      ...(isOutfit && sourceAssetId && (!outfitGroupId || outfitGroupId === "new") ? { sourceAssetId } : {}),
      ...(isOutfit && outfitGroupId && outfitGroupId !== "new" ? { outfitGroupId } : {}),
      ...(isOutfit && outfitGroupId === "new" ? { newOutfitGroupName: newOutfitGroupName.trim() } : {}),
    });
    if (result.success) dismiss();
    else {
      if (result.uploadedCount) setFiles((current) => current.slice(result.uploadedCount));
      if (result.outfitGroupId) { setOutfitGroupId(result.outfitGroupId); setNewOutfitGroupName(""); }
      setError(result.error || "图片上传失败，请重试。");
    }
  }

  return <DialogSurface className="asset-upload-dialog" describedBy="asset-upload-description" labelledBy="asset-upload-title" onRequestClose={dismiss} open={open} returnFocusRef={returnFocusRef}>
      <DialogHeader closeLabel="关闭上传参考图窗口" description="拖入多张图片，或从电脑中选择。分类和名称会随图片一起保存。" descriptionId="asset-upload-description" eyebrow="REFERENCE MATERIALS" onClose={dismiss} pending={pending} title="上传参考图片" titleId="asset-upload-title" />
      <div className="asset-upload-fields"><label><span>图片分类</span><SelectMenu ariaLabel="图片分类" disabled={pending} onChange={(value) => { setRole(value); if (value != "outfit") { setSourceAssetId(""); setOutfitGroupId(""); setNewOutfitGroupName(""); } }} options={categoryOptions} value={role} /></label><label><span>单图名称</span><input disabled={pending || files.length > 1} onChange={(event) => setLabel(event.target.value)} placeholder={files.length > 1 ? "多图使用原文件名" : "例如：正面标准照"} value={label} /></label>{kind === "character" && role === "outfit" ? <><label><span>所属穿搭</span><SelectMenu ariaLabel="上传所属穿搭" disabled={pending} onChange={setOutfitGroupId} options={[{ value: "", label: "待分组" }, ...outfitGroups.map((group) => ({ value: group.id, label: group.name })), { value: "new", label: "新建穿搭" }]} value={outfitGroupId} /></label>{outfitGroupId === "new" ? <label><span>新穿搭名称</span><input aria-label="新穿搭名称" disabled={pending} maxLength={80} onChange={(event) => setNewOutfitGroupName(event.target.value)} placeholder="例如：棕白夏日" value={newOutfitGroupName} /></label> : null}{!outfitGroupId || outfitGroupId === "new" ? <label><span>来源服饰</span><SelectMenu ariaLabel="来源服饰" disabled={pending} onChange={setSourceAssetId} options={outfitOptions} value={sourceAssetId} /></label> : null}</> : null}</div>
      <input accept="image/jpeg,image/png,image/webp,image/gif,image/avif" aria-label="选择要上传的参考图片" className="asset-upload-input" disabled={pending} multiple onChange={selectFiles} ref={inputRef} type="file" />
      <div aria-describedby={error ? "asset-upload-error" : undefined} aria-label="参考图片上传区域" className="asset-upload-dropzone" data-dialog-initial-focus data-dragging={dragging} onClick={openFilePicker} onDragEnter={(event) => { event.preventDefault(); if (!pending) setDragging(true); }} onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }} onDragOver={(event) => event.preventDefault()} onDrop={dropFiles} onKeyDown={handleDropzoneKeyDown} role="button" tabIndex={0}>
        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" /></svg><strong>拖放图片到这里</strong><span>或点击选择 · 最多 20 MB / 张</span>
      </div>
      {files.length ? <ul aria-label="待上传参考图片" className="asset-upload-files">{files.map((file) => <li key={`${file.name}:${file.size}:${file.lastModified}`}><span><strong>{file.name}</strong><small>{displayFileSize(file.size)}</small></span><CloseButton aria-label={`移除 ${file.name}`} disabled={pending} onClick={() => setFiles((current) => current.filter((item) => item !== file))} /></li>)}</ul> : null}
      {error ? <p className="asset-upload-error" id="asset-upload-error" role="alert">{error}</p> : null}
      <DialogActions><button disabled={pending} onClick={dismiss} type="button">取消</button><button disabled={!files.length || pending} onClick={submit} type="button">{pending ? "上传中…" : `上传${files.length ? ` ${files.length} 张` : ""}`}</button></DialogActions>
  </DialogSurface>;
}
