import type { Capture } from "./captures";
import type { ImagePromptStructure, PromptStructure } from "./prompt-structure";
import { topAlignPromptText } from "./prompt-text-formatting";
import type { Prompt, PromptGeneration, PromptInput, PromptMediaType, PromptResult } from "./prompts";

function cloneGeneration(generation: PromptGeneration): PromptGeneration {
  if (generation.kind === "image") {
    return {
      ...generation,
      settings: { ...generation.settings, referenceAssets: generation.settings.referenceAssets.map((asset) => ({ ...asset })) },
    };
  }

  return {
    ...generation,
    settings: { ...generation.settings, referenceAssetIds: [...generation.settings.referenceAssetIds] },
  };
}

export function toPromptDraft(prompt: Prompt): PromptInput {
  return {
    ...(prompt.captureId ? { captureId: prompt.captureId } : {}),
    ...(prompt.articleId ? { articleId: prompt.articleId } : {}),
    isFavorite: prompt.isFavorite,
    title: prompt.title,
    category: prompt.category,
    tags: [...prompt.tags],
    status: prompt.status,
    mediaType: prompt.mediaType,
    model: prompt.model,
    parameters: { ...prompt.parameters },
    generation: cloneGeneration(prompt.generation),
    ...(prompt.positive ? { positive: prompt.positive } : {}),
    negative: prompt.negative,
    ...(prompt.positiveZh !== undefined ? { positiveZh: prompt.positiveZh } : {}),
    ...(prompt.negativeZh !== undefined ? { negativeZh: prompt.negativeZh } : {}),
    sourceText: prompt.sourceText,
    source: prompt.source,
    note: prompt.note,
    example: { ...prompt.example },
    results: prompt.results.map((result) => ({ ...result })),
    projectIds: [...prompt.projectIds],
  };
}

export function resolvePromptResult(results: PromptResult[], activeResultId: string) {
  return results.find((result) => result.id === activeResultId) ?? results.at(-1);
}

export function preferredPromptLanguage(prompt: Pick<Prompt, "positiveZh" | "negativeZh">) {
  return prompt.positiveZh !== undefined || prompt.negativeZh !== undefined ? "zh" : "source";
}

export function restorePromptSourceText(draft: PromptInput): PromptInput {
  if (!draft.sourceText) return draft;
  return { ...draft, positive: draft.sourceText, positiveZh: undefined, negativeZh: undefined };
}

export function formatPromptForCopy(positive: string, negative: string) {
  return `正向提示词：\n${positive}\n\n负向提示词：\n${negative}`;
}

export function composePromptWithAction(basePrompt: string, actionPrompt: string) {
  const base = basePrompt.trim();
  const action = actionPrompt.trim();
  if (!action) return base;
  if (!base) return `当前动作：\n${action}`;
  return `${base}\n\n当前动作：\n${action}`;
}

export function resolveAdjacentPreviewId<T extends { id: string }>(items: T[], activeId: string, direction: -1 | 1) {
  if (items.length === 0) return "";
  const activeIndex = items.findIndex((item) => item.id === activeId);
  const index = activeIndex === -1 ? 0 : activeIndex;
  return items[(index + direction + items.length) % items.length]?.id ?? "";
}

export function resolveAdjacentPreviewTransition<T extends { id: string }>(items: T[], activeId: string, direction: -1 | 1) {
  return { id: resolveAdjacentPreviewId(items, activeId, direction), direction };
}

export function removePreviewAsset<T extends { id: string }>(items: T[], activeId: string, removedId: string) {
  const index = items.findIndex((item) => item.id === removedId);
  const remaining = items.filter((item) => item.id !== removedId);
  if (activeId !== removedId) return { items: remaining, activeId };
  return { items: remaining, activeId: remaining[Math.min(Math.max(index, 0), remaining.length - 1)]?.id ?? "" };
}

export function captureToPromptDraft(capture: Capture): PromptInput {
  const fallbackTitle = capture.rawText.split("\n")[0]?.trim().slice(0, 60);
  return {
    captureId: capture.id,
    isFavorite: false,
    title: capture.sourceTitle || fallbackTitle || "待整理提示词",
    category: "未分类",
    tags: [],
    status: "draft",
    mediaType: "image",
    parameters: {},
    generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
    positive: capture.rawText,
    negative: "",
    sourceText: capture.rawText,
    source: capture.sourceUrl,
    note: capture.imageUrl ? `采集时关联的图片：${capture.imageUrl}` : "",
    example: { kind: "gradient", theme: "ember", caption: capture.imageUrl ? "待下载的网页参考图片" : "未关联生成结果" },
    results: [],
    projectIds: [],
  };
}

const coreSections: ReadonlyArray<[keyof PromptStructure, string]> = [
  ["subject", "主体"],
  ["appearance", "外观与衣着"],
  ["action", "动作与表情"],
  ["scene", "场景与环境"],
  ["composition", "构图与镜头"],
  ["lighting", "光影与色彩"],
  ["style", "风格与质感"],
];

const videoSections: ReadonlyArray<[keyof PromptStructure, string]> = [
  ["subjectMotion", "主体运动"],
  ["environmentMotion", "环境运动"],
  ["cameraMotion", "镜头运动"],
  ["timing", "时间节奏"],
  ["openingFrame", "首帧状态"],
  ["endingFrame", "结束状态"],
];

export function composePromptStructure(structure: PromptStructure, mediaType: PromptMediaType) {
  const sections = mediaType === "video" ? [...coreSections, ...videoSections] : coreSections;
  const positive = sections
    .map(([key, label]) => {
      const value = topAlignPromptText(structure[key]);
      return value ? `${label}：\n${value}` : "";
    })
    .filter(Boolean)
    .join("\n\n");
  return { positive, negative: topAlignPromptText(structure.constraints) };
}

const image2Sections: ReadonlyArray<[keyof Omit<ImagePromptStructure, "suggestion">, string, string]> = [
  ["useCase", "Use case", "用途"],
  ["assetType", "Asset type", "素材类型"],
  ["primaryRequest", "Primary request", "核心画面"],
  ["inputImages", "Input images", "输入图片"],
  ["sceneBackdrop", "Scene/backdrop", "场景与背景"],
  ["subject", "Subject", "主体"],
  ["styleMedium", "Style/medium", "风格与媒介"],
  ["compositionFraming", "Composition/framing", "构图与景别"],
  ["lightingMood", "Lighting/mood", "光线与氛围"],
  ["colorPalette", "Color palette", "色彩方案"],
  ["materialsTextures", "Materials/textures", "材质与纹理"],
  ["textVerbatim", "Text (verbatim)", "画面文字（原样）"],
  ["constraints", "Constraints", "约束"],
  ["avoid", "Avoid", "避免"],
];

export function composeImage2Prompt(structure: ImagePromptStructure, language: "en" | "zh") {
  const separator = language === "zh" ? "：" : ":";
  const sections = image2Sections
    .map(([key, englishLabel, chineseLabel]) => {
      const value = topAlignPromptText(structure[key]);
      return value ? `${language === "zh" ? chineseLabel : englishLabel}${separator}\n${value}` : "";
    })
    .filter(Boolean);
  const suggestion = topAlignPromptText(structure.suggestion);
  if (suggestion) sections.push(`${language === "zh" ? "Yingzao 补充建议（可删除）" : "Suggestion added by Yingzao (optional)"}${separator}\n${suggestion}`);
  return sections.join("\n\n");
}
