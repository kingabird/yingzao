export const codexOrganizerModels = ["gpt-5.6-terra", "gpt-5.6-sol"] as const;
export type CodexOrganizerModel = typeof codexOrganizerModels[number];

export const codexOrganizerReasoningEfforts = ["low", "medium", "high"] as const;
export type CodexOrganizerReasoningEffort = typeof codexOrganizerReasoningEfforts[number];

export type CodexOrganizerOptions = {
  model: CodexOrganizerModel;
  reasoningEffort: CodexOrganizerReasoningEffort;
};

export const defaultCodexOrganizerOptions: CodexOrganizerOptions = {
  model: "gpt-5.6-terra",
  reasoningEffort: "medium",
};

export function isCodexOrganizerModel(value: unknown): value is CodexOrganizerModel {
  return typeof value === "string" && (codexOrganizerModels as readonly string[]).includes(value);
}

export function isCodexOrganizerReasoningEffort(value: unknown): value is CodexOrganizerReasoningEffort {
  return typeof value === "string" && (codexOrganizerReasoningEfforts as readonly string[]).includes(value);
}

export function isLikelyEnglishSource(sourceText: string) {
  const latin = (sourceText.match(/[A-Za-z]/g) ?? []).length;
  const cjk = (sourceText.match(/[\u3400-\u9fff]/g) ?? []).length;
  return latin >= 8 && latin > cjk * 2;
}
