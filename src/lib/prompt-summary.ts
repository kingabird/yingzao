import type { Prompt } from "./prompts";
import { selectPromptPreview, type PromptPreview, type PromptPreviewAsset } from "./prompt-preview";

// Keep the current searchable text, but never serialize version history or result metadata into the list.
export type PromptSummary = Pick<Prompt, "id" | "title" | "category" | "tags" | "status" | "mediaType" | "model" | "isFavorite" | "updatedAt" | "positive" | "positiveZh"> & {
  resultCount: number;
  preview?: PromptPreview;
};

export function toPromptSummary(prompt: Prompt, asset?: PromptPreviewAsset): PromptSummary {
  const { id, title, category, tags, status, mediaType, model, isFavorite, updatedAt, positive, positiveZh } = prompt;
  return { id, title, category, tags, status, mediaType, model, isFavorite, updatedAt, positive, positiveZh,
    resultCount: prompt.results.length, preview: selectPromptPreview(prompt, asset) };
}
