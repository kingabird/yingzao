"use client";

import { type RefObject, useEffect, useRef } from "react";
import { createDialogModalStack } from "@/lib/dialog-modal-stack";
import { createDialogReturnTargetResolver } from "@/lib/dialog-return-focus";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

type AccessibleDialogOptions = {
  dialogRef: RefObject<HTMLElement | null>;
  onRequestClose: () => void;
  closeOnEscape?: boolean;
  open: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
};

const dialogModalStack = createDialogModalStack<HTMLElement>({
  getAriaHidden: (element) => element.getAttribute("aria-hidden"),
  getBodyChildren: () => Array.from(document.body.children).filter((element): element is HTMLElement => element instanceof HTMLElement),
  getBodyOverflow: () => document.body.style.overflow,
  getInert: (element) => element.inert,
  setAriaHidden: (element, value) => { if (value === null) element.removeAttribute("aria-hidden"); else element.setAttribute("aria-hidden", value); },
  setBodyOverflow: (value) => { document.body.style.overflow = value; },
  setInert: (element, value) => { element.inert = value; },
});

export function useAccessibleDialog({ dialogRef, onRequestClose, closeOnEscape = true, open, returnFocusRef }: AccessibleDialogOptions) {
  const closeRef = useRef(onRequestClose);

  useEffect(() => {
    closeRef.current = onRequestClose;
  }, [onRequestClose]);

  useEffect(() => {
    if (!open) return;

    const dialog = dialogRef.current;
    if (!dialog) return;
    const activeDialog = dialog;

    const fallbackReturnTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const resolveReturnTarget = createDialogReturnTargetResolver(returnFocusRef, fallbackReturnTarget);
    const portalRoot = activeDialog.closest<HTMLElement>("[data-dialog-portal]");
    const removeModalLayer = portalRoot ? dialogModalStack.add(portalRoot) : () => {};

    const focusInitialControl = window.requestAnimationFrame(() => {
      const initial = activeDialog.querySelector<HTMLElement>("[data-dialog-initial-focus]")
        || activeDialog.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      initial?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (portalRoot?.inert) return;
      if (event.key === "Escape") {
        if (!closeOnEscape || event.defaultPrevented) return;
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = Array.from(activeDialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable.at(-1) as HTMLElement;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusInitialControl);
      document.removeEventListener("keydown", handleKeyDown, true);
      removeModalLayer();
      window.requestAnimationFrame(() => {
        const returnTarget = resolveReturnTarget();
        if (returnTarget?.isConnected) returnTarget.focus({ preventScroll: true });
      });
    };
  }, [closeOnEscape, dialogRef, open, returnFocusRef]);
}
