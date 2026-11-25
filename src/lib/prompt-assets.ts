import type { PromptResult } from "./prompts";

export type PromptPreviewMode = "source" | "generated";
export type PromptPreviewActionKey = "save-digital-asset" | "open-folder" | "upload";

export type PromptUploadCopy = {
  button: string;
  eyebrow: string;
  title: string;
  description: string;
};

const uploadCopy: Record<PromptPreviewMode, PromptUploadCopy> = {
  generated: {
    button: "上传结果",
    eyebrow: "FORMAL RESULT",
    title: "上传正式结果",
    description: "图片会保存为当前提示词的正式结果，并标记为用户上传。",
  },
  source: {
    button: "上传参考图",
    eyebrow: "REFERENCE MATERIALS",
    title: "上传参考图片",
    description: "图片会保存为参考素材，并直接关联到当前提示词。",
  },
};

export function promptUploadCopy(mode: PromptPreviewMode) {
  return uploadCopy[mode];
}

export function promptUploadEndpoint(promptId: string, mode: PromptPreviewMode) {
  return `/api/prompts/${encodeURIComponent(promptId)}/${mode === "generated" ? "results" : "assets"}`;
}

export function promptPreviewActionKeys({ canSaveAsDigitalAsset, canOpenFolder }: { canSaveAsDigitalAsset: boolean; canOpenFolder: boolean }): PromptPreviewActionKey[] {
  return [
    ...(canSaveAsDigitalAsset ? ["save-digital-asset" as const] : []),
    ...(canOpenFolder ? ["open-folder" as const] : []),
    "upload",
  ];
}

export function readySourceAssets<T extends { id: string; status: string; createdAt: string }>(assets: T[]) {
  return assets.filter((asset) => asset.status === "ready").sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function defaultPromptPreviewMode(generatedCount: number, sourceCount: number): PromptPreviewMode {
  return generatedCount > 0 ? "generated" : sourceCount > 0 ? "source" : "generated";
}

export function resolveSourceAsset<T extends { id: string }>(assets: T[], activeId: string) {
  return assets.find((asset) => asset.id === activeId) ?? assets[0];
}

export function promptResultMediaUrl(promptId: string, result: { id: string; file?: { fileName: string }; url?: string }) {
  if (result.file) return `/api/prompts/${promptId}/results/${result.id}/file`;
  if (result.url) return result.url;
  throw new Error("提示词结果没有可用媒体");
}

export function promptResultSourceLabel(result: Pick<PromptResult, "execution" | "provenance">) {
  if (result.provenance?.type === "user-upload") return "用户上传";
  if (result.execution) return `${result.execution.provider} · ${result.execution.model}`;
  if (result.provenance?.type === "model-generated") return "模型生成";
  return "来源未记录";
}
