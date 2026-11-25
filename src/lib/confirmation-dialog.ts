export function canDismissConfirmationDialog(pending: boolean) {
  return !pending;
}

export type ConfirmationDialogMode = "danger" | "neutral";

export function getConfirmationDialogPresentation(mode: ConfirmationDialogMode) {
  return mode === "neutral"
    ? { confirmClassName: "neutral", eyebrow: "CONFIRM ACTION", icon: "neutral" as const }
    : { confirmClassName: "danger", eyebrow: "CONFIRM DELETION", icon: "danger" as const };
}
