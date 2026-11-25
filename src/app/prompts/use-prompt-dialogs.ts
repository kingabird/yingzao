"use client";

import { useRef, useState } from "react";
import type { ImagePreviewItem } from "../components/image-preview-dialog";
import type { PromptPreviewMode } from "@/lib/prompt-assets";
import type { PromptConfirmationTarget } from "./prompt-detail-types";

type Preview = { items: ImagePreviewItem[]; activeId: string; mode: PromptPreviewMode };
type PromptDialog =
  | { kind: "upload"; target: PromptPreviewMode }
  | { kind: "pose" | "article-picker" | "article-reader" }
  | { kind: "confirmation"; target: NonNullable<PromptConfirmationTarget> }
  | { kind: "preview"; image: Preview }
  | null;

export function usePromptDialogs() {
  const [dialog, setDialog] = useState<PromptDialog>(null);
  const restoreSourceTextTriggerRef = useRef<HTMLButtonElement>(null);
  const posePickerTriggerRef = useRef<HTMLButtonElement>(null);
  const articlePickerTriggerRef = useRef<HTMLButtonElement>(null);
  const articleReaderTriggerRef = useRef<HTMLButtonElement>(null);
  function close(kind: NonNullable<PromptDialog>["kind"]) { setDialog(current => current?.kind === kind ? null : current); }
  return {
    restoreSourceTextTriggerRef, posePickerTriggerRef, articlePickerTriggerRef, articleReaderTriggerRef,
    confirmationTarget: dialog?.kind === "confirmation" ? dialog.target : null,
    setConfirmationTarget: (target: PromptConfirmationTarget) => target ? setDialog({ kind: "confirmation", target }) : close("confirmation"),
    closeConfirmation: () => close("confirmation"),
    uploadDialogOpen: dialog?.kind === "upload",
    uploadTarget: dialog?.kind === "upload" ? dialog.target : null,
    openUpload: (target: PromptPreviewMode) => setDialog({ kind: "upload", target }),
    closeUpload: () => close("upload"),
    posePickerOpen: dialog?.kind === "pose",
    setPosePickerOpen: (open: boolean) => open ? setDialog({ kind: "pose" }) : close("pose"),
    articlePickerOpen: dialog?.kind === "article-picker",
    setArticlePickerOpen: (open: boolean) => open ? setDialog({ kind: "article-picker" }) : close("article-picker"),
    articleReaderOpen: dialog?.kind === "article-reader",
    setArticleReaderOpen: (open: boolean) => open ? setDialog({ kind: "article-reader" }) : close("article-reader"),
    previewImage: dialog?.kind === "preview" ? dialog.image : null,
    setPreviewImage: (image: Preview | null) => image ? setDialog({ kind: "preview", image }) : close("preview"),
  };
}
