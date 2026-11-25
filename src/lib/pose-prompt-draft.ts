import { stat } from "node:fs/promises";
import { getPoseVariantFile, type PoseAssetWriteOptions } from "./pose-assets";
import type { PosePromptSeed } from "./prompt-client-state";

export class PosePromptDraftError extends Error {}

export async function resolvePosePromptSeed(poseId: unknown, variantId: unknown, options: PoseAssetWriteOptions = {}): Promise<PosePromptSeed> {
  if (typeof poseId !== "string" || !poseId || typeof variantId !== "string" || !variantId) throw new PosePromptDraftError("需要同时指定动作和图片版本，请从动作库重新选择");
  const resolved = await getPoseVariantFile(poseId, variantId, options);
  if (!resolved) throw new PosePromptDraftError("所选动作或图片版本已不存在，请从动作库重新选择");
  if (resolved.pose.status === "archived") throw new PosePromptDraftError("所选动作已归档，请先恢复动作再创建提示词");
  const file = await stat(resolved.filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") throw new PosePromptDraftError("所选动作图片文件缺失，请从动作库重新选择");
    throw error;
  });
  if (!file.isFile()) throw new PosePromptDraftError("所选动作图片文件无效，请从动作库重新选择");
  return { poseName: resolved.pose.name, poseReference: { poseId: resolved.pose.id, variantId: resolved.variant.id } };
}
