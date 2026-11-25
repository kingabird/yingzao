"use client";
/* eslint-disable @next/next/no-img-element -- association previews are served by controlled local API routes. */

import type { ReactNode } from "react";
import styles from "./association-option-card.module.css";

export function AssociationOptionGrid({ ariaLabel, children }: { ariaLabel: string; children: ReactNode }) {
  return <div aria-label={ariaLabel} className={styles.grid} role="radiogroup">{children}</div>;
}

type AssociationOptionCardProps = {
  category: string;
  description?: string;
  imageAlt: string;
  imageUrl?: string;
  meta: string;
  onSelect: () => void;
  placeholderLabel?: string;
  portrait?: boolean;
  selected: boolean;
  title: string;
};

export function AssociationOptionCard({
  category,
  description,
  imageAlt,
  imageUrl,
  meta,
  onSelect,
  placeholderLabel = "暂无图片",
  portrait = false,
  selected,
  title,
}: AssociationOptionCardProps) {
  return <button aria-checked={selected} className={`${styles.card}${selected ? ` ${styles.selected}` : ""}`} onClick={onSelect} role="radio" type="button">
    <span className={styles.media}>
      {imageUrl ? <img alt={imageAlt} data-portrait={portrait || undefined} src={imageUrl} /> : <span className={styles.placeholder}>
        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11Z" stroke="currentColor" strokeWidth="1.5"/><path d="m5 17 4.3-4.5 3.2 3 2.1-2.2L20 18M15.5 9.5h.01" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5"/></svg>
        <small>{placeholderLabel}</small>
      </span>}
      {selected ? <i>已选择</i> : null}
    </span>
    <span className={styles.copy}>
      <strong>{title}</strong>
      <span>{category}</span>
      {description ? <p className={styles.description}>{description}</p> : null}
      <small>{meta}</small>
    </span>
  </button>;
}
