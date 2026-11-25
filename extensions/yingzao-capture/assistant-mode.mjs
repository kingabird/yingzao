export const ASSISTANT_FEATURE_KEY = "assistantFeature";

export function normalizeAssistantFeature(value) {
  return value === "video-download" ? "video-download" : "prompt";
}
