export type SelectionCapture = {
  kind: "text";
  rawText: string;
  sourceUrl: string;
};

export function buildSelectionCapture(selectionText: unknown, pageUrl: unknown, tabUrl: unknown): SelectionCapture;
export function selectionTextWithLineBreaks(): string;
