"use client";

import { createPortal } from "react-dom";
import { useRef, type ReactNode, type RefObject } from "react";
import { useAccessibleDialog } from "./use-accessible-dialog";
import styles from "./dialog-surface.module.css";

type DialogSurfaceProps = {
  open: boolean;
  onRequestClose: () => void;
  /** Opt in only for read-only viewers or confirmations without an editable draft. */
  dismissible?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  labelledBy: string;
  describedBy?: string;
  children: ReactNode;
  size?: "compact" | "standard" | "wide";
  className?: string;
  role?: "dialog" | "alertdialog";
};

export default function DialogSurface({ open, onRequestClose, dismissible = false, returnFocusRef, labelledBy, describedBy, children, size = "standard", className, role = "dialog" }: DialogSurfaceProps) {
  const dialogRef = useRef<HTMLElement>(null);
  useAccessibleDialog({ dialogRef, onRequestClose, closeOnEscape: dismissible, open, returnFocusRef });

  if (!open) return null;

  return createPortal(
    <div className={styles.backdrop} data-dialog-portal onMouseDown={(event) => { if (dismissible && event.target === event.currentTarget) onRequestClose(); }}>
      <section aria-describedby={describedBy} aria-labelledby={labelledBy} aria-modal="true" className={[styles.surface, size === "compact" ? styles.compact : size === "wide" ? styles.wide : "", className].filter(Boolean).join(" ")} ref={dialogRef} role={role} tabIndex={-1}>
        {children}
      </section>
    </div>,
    document.body,
  );
}
