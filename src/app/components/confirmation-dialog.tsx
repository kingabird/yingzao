"use client";

import { useId, type RefObject } from "react";
import DialogSurface from "./dialog-surface";
import { canDismissConfirmationDialog, getConfirmationDialogPresentation, type ConfirmationDialogMode } from "@/lib/confirmation-dialog";
import styles from "./confirmation-dialog.module.css";

type ConfirmationDialogProps = {
  open: boolean;
  pending?: boolean;
  mode?: ConfirmationDialogMode;
  eyebrow?: string;
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export default function ConfirmationDialog({ open, pending = false, mode = "danger", eyebrow, title, description, confirmLabel, pendingLabel, onCancel, onConfirm, returnFocusRef }: ConfirmationDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const presentation = getConfirmationDialogPresentation(mode);
  const activePendingLabel = pendingLabel || (mode === "danger" ? "删除中…" : "处理中…");
  return <DialogSurface dismissible describedBy={descriptionId} labelledBy={titleId} onRequestClose={() => { if (canDismissConfirmationDialog(pending)) onCancel(); }} open={open} returnFocusRef={returnFocusRef} role="alertdialog" size="compact" className={[styles.content, styles[presentation.confirmClassName]].join(" ")}>
        <div aria-hidden="true" className={[styles.icon, styles[presentation.icon]].join(" ")}>
          <svg fill="none" viewBox="0 0 24 24">{presentation.icon === "danger" ? <path d="M12 8v5m0 3h.01M10.3 3.9 2.9 16.7a2 2 0 0 0 1.73 3h14.74a2 2 0 0 0 1.73-3L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /> : <path d="M12 11v5m0-8h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />}</svg>
        </div>
        <div>
          <p className="eyebrow">{eyebrow || presentation.eyebrow}</p>
          <h2 id={titleId}>{title}</h2>
          <p id={descriptionId}>{description}</p>
        </div>
        <footer className={styles.actions}>
          <button data-dialog-initial-focus disabled={pending} onClick={onCancel} type="button">取消</button>
          <button className={styles[presentation.confirmClassName]} disabled={pending} onClick={onConfirm} type="button">{pending ? activePendingLabel : confirmLabel}</button>
        </footer>
  </DialogSurface>;
}
