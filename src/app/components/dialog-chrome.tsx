import type { ReactNode } from "react";
import CloseButton from "@/app/components/close-button";
import styles from "./dialog-chrome.module.css";

type DialogHeaderProps = {
  closeLabel: string;
  description?: ReactNode;
  descriptionId?: string;
  eyebrow: ReactNode;
  onClose: () => void;
  pending?: boolean;
  title: ReactNode;
  titleId: string;
};

export function DialogHeader({ closeLabel, description, descriptionId, eyebrow, onClose, pending = false, title, titleId }: DialogHeaderProps) {
  return (
    <header className={styles.header}>
      <div>
        <p className={`eyebrow ${styles.eyebrow}`}>{eyebrow}</p>
        <h2 id={titleId}>{title}</h2>
        {description ? <p className={styles.description} id={descriptionId}>{description}</p> : null}
      </div>
      <CloseButton aria-label={closeLabel} className={styles.close} disabled={pending} onClick={onClose} />
    </header>
  );
}

export function DialogActions({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <footer className={styles.actions} data-has-note={Boolean(note)}>
      {note ? <span className={styles.note}>{note}</span> : null}
      <div>{children}</div>
    </footer>
  );
}
