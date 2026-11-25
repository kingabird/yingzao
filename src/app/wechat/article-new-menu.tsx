"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { ArticleType } from "@/lib/articles";

export default function ArticleNewMenu({
  onSelect,
}: {
  onSelect: (type: ArticleType, returnFocusTarget: HTMLButtonElement) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusIndex = useRef<number | null>(null);

  useEffect(() => {
    if (!open || pendingFocusIndex.current === null) return;
    itemRefs.current[pendingFocusIndex.current]?.focus();
    pendingFocusIndex.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  function openAndFocus(index: number) {
    if (open && itemRefs.current[index]) {
      itemRefs.current[index]?.focus();
      return;
    }
    pendingFocusIndex.current = index;
    setOpen(true);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = itemRefs.current.findIndex((item) => item === document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (currentIndex + direction + itemRefs.current.length) % itemRefs.current.length;
      itemRefs.current[nextIndex]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      itemRefs.current[event.key === "Home" ? 0 : itemRefs.current.length - 1]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  function select(type: ArticleType) {
    const trigger = triggerRef.current;
    if (!trigger) return;
    setOpen(false);
    onSelect(type, trigger);
  }

  return (
    <div className="article-new-menu" ref={rootRef}>
      <button
        aria-controls={menuId}
        aria-expanded={open}
        aria-haspopup="menu"
        className="article-primary-action article-new-menu-trigger"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            openAndFocus(0);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            openAndFocus(1);
          }
        }}
        ref={triggerRef}
        type="button"
      >
        新建
        <svg aria-hidden="true" viewBox="0 0 12 8">
          <path d="m1 1 5 5 5-5" />
        </svg>
      </button>
      {open ? (
        <div aria-label="选择新建内容类型" className="article-new-menu-list" id={menuId} onKeyDown={handleMenuKeyDown} role="menu">
          <button onClick={() => select("article")} ref={(element) => { itemRefs.current[0] = element; }} role="menuitem" type="button">
            <strong>文章</strong>
            <span>完整正文，可添加多张图片</span>
          </button>
          <button onClick={() => select("carousel")} ref={(element) => { itemRefs.current[1] = element; }} role="menuitem" type="button">
            <strong>图文</strong>
            <span>图片轮播加一段说明文字</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
