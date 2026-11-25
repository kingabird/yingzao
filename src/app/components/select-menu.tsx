"use client";

import { type KeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { reduceSelectMenuKeyboard } from "@/lib/select-menu";
import styles from "./select-menu.module.css";

export type SelectMenuOption = { label: string; value: string };

type SelectMenuProps = {
  ariaLabel: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  value: string;
};

type MenuPosition = { left: number; maxHeight: number; top: number; width: number };

export default function SelectMenu({ ariaLabel, disabled = false, onChange, options, value }: SelectMenuProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<MenuPosition>({ left: 0, maxHeight: 280, top: 0, width: 0 });
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));
  const selectedOption = options[selectedIndex];

  function openMenu() {
    if (disabled || !options.length) return;
    setActiveIndex(selectedIndex);
    setOpen(true);
  }

  function closeMenu({ restoreFocus = false } = {}) {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  }

  function selectOption(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setActiveIndex(index);
    closeMenu({ restoreFocus: true });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled || !options.length) return;
    const result = reduceSelectMenuKeyboard({ activeIndex, open }, event.key, options.length);
    if (result.open === open && result.activeIndex === activeIndex && !result.close && !result.select) return;
    if (event.key !== "Tab") event.preventDefault();
    if (result.select) {
      selectOption(result.activeIndex);
      return;
    }
    setActiveIndex(result.activeIndex);
    setOpen(result.open);
    if (result.close && event.key === "Escape") buttonRef.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open) return;

    function updatePosition() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const viewportGutter = 8;
      const optionHeight = Number.parseFloat(window.getComputedStyle(button).getPropertyValue("--button-height")) || 36;
      const menuHeight = (count: number) => count * optionHeight + Math.max(0, count - 1) * 2 + 10;
      const estimatedHeight = Math.min(280, menuHeight(options.length));
      const roomBelow = window.innerHeight - rect.bottom - viewportGutter;
      const roomAbove = rect.top - viewportGutter;
      const openAbove = roomBelow < Math.min(estimatedHeight, menuHeight(4)) && roomAbove > roomBelow;
      const maxHeight = Math.max(menuHeight(2), Math.min(280, (openAbove ? roomAbove : roomBelow) - 6));
      const width = Math.min(rect.width, window.innerWidth - viewportGutter * 2);
      const left = Math.min(Math.max(viewportGutter, rect.left), window.innerWidth - width - viewportGutter);
      const top = openAbove
        ? Math.max(viewportGutter, rect.top - Math.min(estimatedHeight, maxHeight) - 6)
        : rect.bottom + 6;
      setPosition({ left, maxHeight, top, width });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;

    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu({ restoreFocus: true });
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    }

    function handleScroll(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      closeMenu();
    }

    window.addEventListener("keydown", handleEscape, true);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("scroll", handleScroll, true);
    window.addEventListener("scroll", handleScroll, true);
    document.addEventListener("wheel", handleScroll, { capture: true, passive: true });
    document.addEventListener("touchmove", handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("keydown", handleEscape, true);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("wheel", handleScroll, true);
      document.removeEventListener("touchmove", handleScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  return <div className={styles.root}>
    <button aria-activedescendant={open ? `${listboxId}-option-${activeIndex}` : undefined} aria-controls={listboxId} aria-expanded={open} aria-haspopup="listbox" aria-label={ariaLabel} className={styles.trigger} disabled={disabled} onClick={() => open ? closeMenu() : openMenu()} onKeyDown={handleKeyDown} ref={buttonRef} role="combobox" type="button"><span>{selectedOption?.label || "请选择"}</span><svg aria-hidden="true" fill="none" viewBox="0 0 20 20"><path d="m6 8 4 4 4-4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" /></svg></button>
    {open ? createPortal(<div className={styles.menu} data-select-portal ref={menuRef} style={{ left: position.left, maxHeight: position.maxHeight, top: position.top, width: position.width }}><div aria-label={ariaLabel} className={styles.listbox} id={listboxId} role="listbox">{options.map((option, index) => <button aria-selected={option.value === value} className={styles.option} data-active={index === activeIndex} data-option-index={index} id={`${listboxId}-option-${index}`} key={option.value} onClick={() => selectOption(index)} onMouseEnter={() => setActiveIndex(index)} role="option" tabIndex={-1} type="button"><span>{option.label}</span>{option.value === value ? <small>当前</small> : null}</button>)}</div></div>, document.body) : null}
  </div>;
}
