export const ASSISTANT_FEATURE_KEY: "assistantFeature";
export type AssistantFeature = "prompt" | "video-download";
export function normalizeAssistantFeature(value: unknown): AssistantFeature;
