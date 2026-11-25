import { access } from "node:fs/promises";
import { getPoseAssetById, getPoseVariantFile, type PoseVariantRole } from "./pose-assets";
import { getPrompt } from "./prompts";

export type PromptPoseContextOptions = {
  promptStoragePath?: string;
  poseStoragePath?: string;
  mediaRoot?: string;
};

export type PromptPoseContext = {
  poseId: string;
  revision: number;
  name: string;
  summary: string;
  variantId: string;
  variantRole: PoseVariantRole;
  variantLabel: string;
  mimeType: string;
  byteSize: number;
  filePath: string;
  fileUrl: string;
};

export class PromptPoseContextError extends Error {}

export async function buildPromptPoseContext(promptId: string, options: PromptPoseContextOptions = {}): Promise<PromptPoseContext | null> {
  const prompt = await getPrompt(promptId, options.promptStoragePath);
  if (!prompt || prompt.generation.kind !== "image") return null;
  const reference = prompt.generation.settings.poseReference;
  if (!reference) return null;

  const pose = await getPoseAssetById(reference.poseId, options.poseStoragePath);
  if (!pose) throw new PromptPoseContextError("引用的动作不存在");
  if (pose.status === "archived") throw new PromptPoseContextError("引用的动作已归档");
  const resolved = await getPoseVariantFile(reference.poseId, reference.variantId, {
    storagePath: options.poseStoragePath,
    mediaRoot: options.mediaRoot,
  });
  if (!resolved) throw new PromptPoseContextError("引用的动作版本不存在");
  try {
    await access(resolved.filePath);
  } catch {
    throw new PromptPoseContextError("引用的动作图片文件缺失");
  }

  return {
    poseId: pose.id,
    revision: pose.revision,
    name: pose.name,
    summary: pose.summary,
    variantId: resolved.variant.id,
    variantRole: resolved.variant.role,
    variantLabel: resolved.variant.label,
    mimeType: resolved.variant.mimeType,
    byteSize: resolved.variant.byteSize,
    filePath: resolved.filePath,
    fileUrl: `/api/pose-assets/${pose.id}/variants/${resolved.variant.id}/file`,
  };
}
