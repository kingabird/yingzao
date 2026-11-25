import { assetFilePath, type Asset } from "@/lib/assets";
import { generatedPromptResultFilePath } from "@/lib/generated-prompt-results";
import type { Prompt } from "@/lib/prompts";

type RevealImageTarget = { resultId?: string; assetId?: string };

export function resolvePromptImageFile(
  prompt: Prompt,
  target: RevealImageTarget,
  asset?: Asset,
  options: { mediaRoot?: string; assetRoot?: string } = {},
) {
  if (target.resultId) {
    const result = prompt.results.find((item) => item.id === target.resultId && item.kind === "image");
    return result?.file ? generatedPromptResultFilePath(prompt.id, result.file.fileName, options.mediaRoot) : undefined;
  }

  if (!target.assetId || !asset || asset.id !== target.assetId) return undefined;
  if (asset.promptId !== prompt.id || asset.kind !== "image" || asset.status !== "ready" || !asset.localFileName) return undefined;

  try {
    return assetFilePath(asset, options.assetRoot);
  } catch {
    return undefined;
  }
}
