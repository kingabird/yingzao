import { extractCaptureFormatImportMetadataWithCodex, organizeCapturePromptWithCodex, type CaptureFormatImportMetadata, type CapturePromptOrganization, type CapturePromptOrganizationInput } from "./capture-prompt-organizer";
import { defaultCodexOrganizerOptions, isLikelyEnglishSource, type CodexOrganizerOptions } from "./codex-organizer-options";
import { linkCaptureAssetsToPrompt } from "./assets";
import { deleteCapture, getCapture, type Capture } from "./captures";
import { composeImage2Prompt, composePromptStructure } from "./prompt-detail";
import {
  createPrompt,
  findPromptByCaptureId,
  getPrompt,
  readPromptLibrary,
  type Prompt,
  type PromptGeneration,
  type PromptInput,
  type PromptLibrary,
  type PromptMediaType,
} from "./prompts";

export type CaptureImportResult = { prompt: Prompt; reused: boolean };
export type CaptureImportOptions = CodexOrganizerOptions;

export type CaptureImportDependencies = {
  getCapture: (id: string) => Promise<Capture | undefined>;
  getPrompt: (id: string) => Promise<Prompt | undefined>;
  findPromptByCaptureId: (captureId: string) => Promise<Prompt | undefined>;
  readPromptLibrary: () => Promise<PromptLibrary>;
  organize: (input: CapturePromptOrganizationInput, signal?: AbortSignal) => Promise<CapturePromptOrganization>;
  extractFormatMetadata: (input: CapturePromptOrganizationInput, signal?: AbortSignal) => Promise<CaptureFormatImportMetadata>;
  createPrompt: (input: PromptInput) => Promise<Prompt>;
  linkCaptureAssetsToPrompt: (captureId: string, promptId: string) => Promise<number>;
  deleteCapture: (captureId: string) => Promise<boolean>;
};

export class CaptureImportError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export class CaptureImportPartialError extends Error {
  constructor(readonly promptId: string) {
    super("提示词已创建，但采集或素材关联暂时无法完整更新");
  }
}

const defaultDependencies: CaptureImportDependencies = {
  getCapture,
  getPrompt,
  findPromptByCaptureId,
  readPromptLibrary,
  organize: organizeCapturePromptWithCodex,
  extractFormatMetadata: extractCaptureFormatImportMetadataWithCodex,
  createPrompt,
  linkCaptureAssetsToPrompt,
  deleteCapture,
};

const inFlight = new Map<string, Promise<CaptureImportResult>>();

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function generationFor(mediaType: PromptMediaType): PromptGeneration {
  return mediaType === "video"
    ? { kind: "video", mode: "text-to-video", settings: { durationSec: 5, fps: 24, resolution: "1080p", referenceAssetIds: [] } }
    : { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } };
}

function buildPromptInput(capture: Capture, organization: CapturePromptOrganization): PromptInput {
  if (organization.mediaType === "image") {
    const language = isLikelyEnglishSource(capture.rawText) ? "en" : "zh";
    const positive = composeImage2Prompt(organization.imageStructure, language);
    if (!positive) throw new CaptureImportError("Codex 没有生成可用的正向提示词", 502);
    return {
      captureId: capture.id,
      isFavorite: false,
      title: organization.title,
      category: organization.category,
      tags: organization.tags,
      status: "draft",
      mediaType: "image",
      model: "Image 2",
      parameters: { aspectRatio: "由正向提示词决定", styleHint: "Image 2" },
      generation: generationFor("image"),
      positive,
      negative: "",
      ...(organization.translation.positive ? { positiveZh: organization.translation.positive, negativeZh: "" } : {}),
      sourceText: capture.rawText,
      source: capture.sourceUrl,
      note: capture.imageUrl ? `采集时关联的图片：${capture.imageUrl}` : "",
      example: { kind: "gradient", theme: "ember", caption: capture.imageUrl ? "待下载的网页参考图片" : "未关联生成结果" },
      results: [],
      projectIds: [],
    };
  }

  const composed = composePromptStructure(organization.structure, organization.mediaType);
  if (!composed.positive) throw new CaptureImportError("Codex 没有生成可用的正向提示词", 502);
  return {
    captureId: capture.id,
    isFavorite: false,
    title: organization.title,
    category: organization.category,
    tags: organization.tags,
    status: "draft",
    mediaType: organization.mediaType,
    parameters: {},
    generation: generationFor(organization.mediaType),
    positive: composed.positive,
    negative: composed.negative,
    ...(organization.translation.positive || organization.translation.negative ? { positiveZh: organization.translation.positive, negativeZh: organization.translation.negative } : {}),
    sourceText: capture.rawText,
    source: capture.sourceUrl,
    note: capture.imageUrl ? `采集时关联的图片：${capture.imageUrl}` : "",
    example: { kind: "gradient", theme: "ember", caption: capture.imageUrl ? "待下载的网页参考图片" : "未关联生成结果" },
    results: [],
    projectIds: [],
  };
}

function buildFormattedPromptInput(capture: Capture, metadata: CaptureFormatImportMetadata): PromptInput {
  return {
    captureId: capture.id,
    isFavorite: false,
    title: metadata.title,
    category: metadata.category,
    tags: metadata.tags,
    status: "draft",
    mediaType: metadata.mediaType,
    parameters: {},
    generation: generationFor(metadata.mediaType),
    positive: capture.rawText,
    negative: "",
    ...(metadata.translation.positive ? { positiveZh: metadata.translation.positive, negativeZh: metadata.translation.negative } : {}),
    sourceText: capture.rawText,
    source: capture.sourceUrl,
    note: capture.imageUrl ? `采集时关联的图片：${capture.imageUrl}` : "",
    example: { kind: "gradient", theme: "ember", caption: capture.imageUrl ? "待下载的网页参考图片" : "未关联生成结果" },
    results: [],
    projectIds: [],
  };
}

async function linkExistingCapture(capture: Capture, prompt: Prompt, dependencies: CaptureImportDependencies): Promise<CaptureImportResult> {
  try {
    await dependencies.linkCaptureAssetsToPrompt(capture.id, prompt.id);
    if (!await dependencies.deleteCapture(capture.id)) throw new Error("capture missing");
  } catch {
    throw new CaptureImportPartialError(prompt.id);
  }
  return { prompt, reused: true };
}

async function performImport(captureId: string, signal: AbortSignal | undefined, dependencies: CaptureImportDependencies, options: CaptureImportOptions): Promise<CaptureImportResult> {
  const capture = await dependencies.getCapture(captureId);
  if (!capture) throw new CaptureImportError("没有找到这条采集内容", 404);

  if (capture.promptId) {
    const linkedPrompt = await dependencies.getPrompt(capture.promptId);
    if (linkedPrompt) return linkExistingCapture(capture, linkedPrompt, dependencies);
  }

  const existingPrompt = await dependencies.findPromptByCaptureId(capture.id);
  if (existingPrompt) return linkExistingCapture(capture, existingPrompt, dependencies);
  if (capture.status === "converted") throw new CaptureImportError("采集状态异常，无法找到已关联提示词", 409);
  if (!capture.rawText.trim()) throw new CaptureImportError("这条采集内容没有可整理的文字", 400);

  const library = await dependencies.readPromptLibrary();
  const organization = await dependencies.organize({
    sourceText: capture.rawText,
    categories: unique(library.prompts.map((prompt) => prompt.category)),
    tags: unique(library.prompts.flatMap((prompt) => prompt.tags)),
    ...options,
  }, signal);
  const prompt = await dependencies.createPrompt(buildPromptInput(capture, organization));

  try {
    await dependencies.linkCaptureAssetsToPrompt(capture.id, prompt.id);
    if (!await dependencies.deleteCapture(capture.id)) throw new Error("capture missing");
  } catch {
    throw new CaptureImportPartialError(prompt.id);
  }
  return { prompt, reused: false };
}

async function performFormattedImport(captureId: string, signal: AbortSignal | undefined, dependencies: CaptureImportDependencies, options: CaptureImportOptions): Promise<CaptureImportResult> {
  const capture = await dependencies.getCapture(captureId);
  if (!capture) throw new CaptureImportError("没有找到这条采集内容", 404);

  if (capture.promptId) {
    const linkedPrompt = await dependencies.getPrompt(capture.promptId);
    if (linkedPrompt) return linkExistingCapture(capture, linkedPrompt, dependencies);
  }

  const existingPrompt = await dependencies.findPromptByCaptureId(capture.id);
  if (existingPrompt) return linkExistingCapture(capture, existingPrompt, dependencies);
  if (capture.status === "converted") throw new CaptureImportError("采集状态异常，无法找到已关联提示词", 409);
  if (!capture.rawText.trim()) throw new CaptureImportError("这条采集内容没有可整理的文字", 400);

  const library = await dependencies.readPromptLibrary();
  const metadata = await dependencies.extractFormatMetadata({
    sourceText: capture.rawText,
    categories: unique(library.prompts.map((prompt) => prompt.category)),
    tags: unique(library.prompts.flatMap((prompt) => prompt.tags)),
    ...options,
  }, signal);
  const prompt = await dependencies.createPrompt(buildFormattedPromptInput(capture, metadata));

  try {
    await dependencies.linkCaptureAssetsToPrompt(capture.id, prompt.id);
    if (!await dependencies.deleteCapture(capture.id)) throw new Error("capture missing");
  } catch {
    throw new CaptureImportPartialError(prompt.id);
  }
  return { prompt, reused: false };
}

export async function importCaptureAsPrompt(
  captureId: string,
  signal?: AbortSignal,
  dependencies: CaptureImportDependencies = defaultDependencies,
  options: CaptureImportOptions = defaultCodexOrganizerOptions,
): Promise<CaptureImportResult> {
  const normalizedId = captureId.trim();
  if (!normalizedId) throw new CaptureImportError("采集编号不能为空", 400);
  const current = inFlight.get(normalizedId);
  if (current) return current;

  const task = performImport(normalizedId, signal, dependencies, options);
  inFlight.set(normalizedId, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(normalizedId) === task) inFlight.delete(normalizedId);
  }
}

export async function importFormattedCaptureAsPrompt(
  captureId: string,
  signal?: AbortSignal,
  dependencies: CaptureImportDependencies = defaultDependencies,
  options: CaptureImportOptions = defaultCodexOrganizerOptions,
): Promise<CaptureImportResult> {
  const normalizedId = captureId.trim();
  if (!normalizedId) throw new CaptureImportError("采集编号不能为空", 400);
  const current = inFlight.get(normalizedId);
  if (current) return current;

  const task = performFormattedImport(normalizedId, signal, dependencies, options);
  inFlight.set(normalizedId, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(normalizedId) === task) inFlight.delete(normalizedId);
  }
}
