import type { Asset } from "./assets";
import { defaultPromptPreviewMode, readySourceAssets } from "./prompt-assets";
import { preferredPromptLanguage, toPromptDraft } from "./prompt-detail";
import type { Prompt, PromptGeneration, PromptInput, PromptMediaType, PromptPoseReference } from "./prompts";

export type PosePromptSeed = { poseName: string; poseReference: PromptPoseReference };

export function createPosePromptDraft(seed: PosePromptSeed): PromptInput {
  return {
    ...createBlankPromptDraft(), title: `${seed.poseName} · 新创作`,
    generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [], poseReference: { ...seed.poseReference } } },
  };
}

export function createBlankPromptDraft(): PromptInput {
  return {
    isFavorite: false,
    articleId: undefined,
    title: "未命名提示词",
    category: "未分类",
    tags: [],
    status: "draft",
    mediaType: "image",
    parameters: {},
    generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
    positive: "",
    negative: "",
    sourceText: "",
    source: "",
    note: "",
    example: { kind: "gradient", theme: "ember", caption: "未关联生成结果" },
    results: [],
    projectIds: [],
  };
}

function generationFor(mediaType: PromptMediaType): PromptGeneration {
  return mediaType === "image"
    ? { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } }
    : { kind: "video", mode: "text-to-video", settings: { durationSec: 5, fps: 24, resolution: "1080p", referenceAssetIds: [] } };
}

export function applyPromptMediaType(draft: PromptInput, mediaType: PromptMediaType): PromptInput {
  const withoutModel = { ...draft };
  delete withoutModel.model;
  return { ...withoutModel, mediaType, generation: generationFor(mediaType) };
}

export function updatePromptTagsInput(value: string) {
  return {
    value,
    tags: value.replaceAll("，", ",").split(","),
  };
}

export function loadedPromptClientState(prompt: Prompt, assets: Asset[]) {
  const sourceAssets = readySourceAssets(assets);
  const promptLanguage: "source" | "zh" = preferredPromptLanguage(prompt);
  return {
    draft: toPromptDraft(prompt),
    sourceAssets,
    activeResultId: prompt.results.at(-1)?.id ?? "",
    activeSourceAssetId: sourceAssets[0]?.id ?? "",
    previewMode: defaultPromptPreviewMode(prompt.results.length, sourceAssets.length),
    promptLanguage,
  };
}

export function mergeUploadedSourceAssets(current: Asset[], uploaded: Asset[]) {
  const sourceAssets = readySourceAssets([...uploaded, ...current]);
  return {
    sourceAssets,
    activeSourceAssetId: uploaded[0]?.id ?? sourceAssets[0]?.id ?? "",
  };
}
