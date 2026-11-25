"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { bindPromptPreviewKeyboardShortcuts, createImagePreviewSession, nextPromptPreviewZoom, resolveAdjacentImageIndex } from "@/lib/prompt-preview";
import { ImagePreviewDialogFrame, type ImagePreviewItem } from "./image-preview-dialog-frame";
import styles from "./image-preview-dialog.module.css";
import { useAccessibleDialog } from "./use-accessible-dialog";

export type { ImagePreviewItem } from "./image-preview-dialog-frame";
export type ImagePreviewState = { items: ImagePreviewItem[]; activeId: string };

type ImagePreviewDialogProps = {
  preview: ImagePreviewState | null;
  onActiveChange?: (id: string) => void;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

function OpenImagePreviewDialog({ preview, onActiveChange, onClose, returnFocusRef }: Omit<ImagePreviewDialogProps, "preview"> & { preview: ImagePreviewState }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [session, setSession] = useState(() => createImagePreviewSession(preview.items, preview.activeId));
  const { activeIndex, slideDirection, zoom } = session;
  const items = preview.items;

  const closePreview = useCallback(() => {
    onClose();
  }, [onClose]);

  const selectImage = useCallback((id: string, direction?: -1 | 1) => {
    const nextIndex = items.findIndex((item) => item.id === id);
    if (nextIndex < 0 || nextIndex === activeIndex) return;
    setSession((current) => ({
      ...current,
      activeIndex: nextIndex,
      slideDirection: direction ?? current.slideDirection,
    }));
    onActiveChange?.(id);
  }, [activeIndex, items, onActiveChange]);

  useEffect(() => {
    return bindPromptPreviewKeyboardShortcuts(document, (action) => {
      if (action === "previous") {
        const nextIndex = resolveAdjacentImageIndex(items.length, activeIndex, -1);
        selectImage(items[nextIndex]?.id, -1);
      }
      if (action === "next") {
        const nextIndex = resolveAdjacentImageIndex(items.length, activeIndex, 1);
        selectImage(items[nextIndex]?.id, 1);
      }
    });
  }, [activeIndex, items, selectImage]);

  useAccessibleDialog({ dialogRef, onRequestClose: closePreview, open: true, returnFocusRef });

  const activeId = items[activeIndex]?.id ?? items[0].id;

  return createPortal(
    <div className={styles.backdrop} data-dialog-portal onMouseDown={(event) => { if (event.target === event.currentTarget) closePreview(); }}>
      <ImagePreviewDialogFrame
        activeId={activeId}
        classNames={{ close: styles.close, dialog: styles.dialog, navigation: styles.navigation, zoom: styles.zoom }}
        dialogRef={dialogRef}
        items={items}
        onClose={closePreview}
        onSelect={selectImage}
        onZoomIn={() => setSession((current) => ({ ...current, zoom: nextPromptPreviewZoom(current.zoom, 1) }))}
        onZoomOut={() => setSession((current) => ({ ...current, zoom: nextPromptPreviewZoom(current.zoom, -1) }))}
        slideDirection={slideDirection}
        zoom={zoom}
      />
    </div>,
    document.body,
  );
}

export default function ImagePreviewDialog(props: ImagePreviewDialogProps) {
  if (!props.preview || props.preview.items.length === 0) return null;
  return <OpenImagePreviewDialog {...props} preview={props.preview} />;
}
