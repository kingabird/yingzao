import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { createJsonRepository } from "./json-repository";
export type PromptStatus = "draft" | "published";
export type PromptMediaType = "image" | "video";

export type PromptReferenceRole = "character" | "outfit" | "composition" | "style" | "other";
export type PromptReference = { assetId: string; role: PromptReferenceRole };
export type PromptPoseReference = { poseId: string; variantId: string };

export type ImageGeneration = {
  kind: "image";
  mode: "generate" | "edit";
  settings: { count: number; quality?: "standard" | "high"; referenceAssets: PromptReference[]; poseReference?: PromptPoseReference };
};

export type VideoGeneration = {
  kind: "video";
  mode: "text-to-video" | "image-to-video" | "video-to-video";
  settings: { durationSec: number; fps?: number; resolution?: string; motion?: string; camera?: string; firstFrameAssetId?: string; lastFrameAssetId?: string; referenceAssetIds: string[] };
};

export type PromptGeneration = ImageGeneration | VideoGeneration;

export type PromptMediaFile = {
  fileName: string;
  mimeType: string;
  byteSize: number;
};

export type PromptResultProvenance = {
  type: "user-upload" | "model-generated";
  originalFileName?: string;
};

export type PromptResult = {
  id: string;
  kind: PromptMediaType;
  file?: PromptMediaFile;
  url?: string;
  action?: string;
  actionPrompt?: string;
  posterUrl?: string;
  durationSec?: number;
  execution?: { provider: string; model: string; resolvedSize?: string; quality?: "standard" | "high" };
  provenance?: PromptResultProvenance;
  createdAt: string;
};

export type PromptVersion = {
  id: string;
  savedAt: string;
  positive?: string;
  negative: string;
  positiveZh?: string;
  negativeZh?: string;
  note: string;
  sourceText?: string;
};

export type Prompt = {
  id: string;
  captureId?: string;
  articleId?: string;
  isFavorite: boolean;
  title: string;
  category: string;
  tags: string[];
  status: PromptStatus;
  mediaType: PromptMediaType;
  /** Filled after execution; a draft must not claim an unselected provider model. */
  model?: string;
  parameters: { aspectRatio?: string; styleHint?: string };
  generation: PromptGeneration;
  positive?: string;
  negative: string;
  positiveZh?: string;
  negativeZh?: string;
  sourceText: string;
  source: string;
  note: string;
  example: { kind: "gradient"; theme: string; caption: string };
  results: PromptResult[];
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
  versions: PromptVersion[];
};

export type PromptLibrary = { prompts: Prompt[] };
export type PromptInput = Omit<Prompt, "id" | "createdAt" | "updatedAt" | "versions">;

export class PromptValidationError extends Error {}

type PromptAssociationWriteOptions = {
  storagePath?: string;
  now?: () => string;
};

function defaultStoragePath() {
  return process.env.YINGZAO_PROMPTS_PATH || join(process.cwd(), "data", "prompts.json");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown, field: string, required = true) {
  if (typeof value !== "string") {
    if (required) throw new PromptValidationError(`${field}不能为空`);
    return "";
  }
  const text = value.trim();
  if (required && !text) throw new PromptValidationError(`${field}不能为空`);
  return text;
}

function readOptionalString(value: unknown, field: string) {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new PromptValidationError(`${field}必须是文本`);
  return value.trim() || undefined;
}

function readStringArray(value: unknown, field: string) {
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new PromptValidationError(`${field}必须是文本列表`);
  }
  return value.map((entry) => entry.trim()).filter(Boolean);
}

function readReferenceAssets(value: unknown, legacyValue: unknown): PromptReference[] {
  if (Array.isArray(value)) {
    return value.map((entry, index) => {
      if (!isRecord(entry)) throw new PromptValidationError(`参考素材 ${index + 1} 格式无效`);
      const assetId = readString(entry.assetId, "参考素材编号");
      const role = readString(entry.role, "参考素材角色", false) || "other";
      if (!["character", "outfit", "composition", "style", "other"].includes(role)) throw new PromptValidationError("参考素材角色无效");
      return { assetId, role: role as PromptReferenceRole };
    });
  }
  return readStringArray(legacyValue, "参考素材").map((assetId) => ({ assetId, role: "other" as const }));
}

function readPoseReference(value: unknown): PromptPoseReference | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) throw new PromptValidationError("动作引用格式无效");
  return {
    poseId: readString(value.poseId, "动作编号"),
    variantId: readString(value.variantId, "动作变体编号"),
  };
}

function readOptionalNumber(value: unknown, field: string) {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new PromptValidationError(`${field}必须是非负数字`);
  return value;
}

function readBoolean(value: unknown, field: string, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw new PromptValidationError(`${field}必须是布尔值`);
  return value;
}

function validateGeneration(value: unknown, mediaType: PromptMediaType): PromptGeneration {
  if (!isRecord(value) || !isRecord(value.settings)) throw new PromptValidationError("生成设置格式无效");

  if (mediaType === "image") {
    if (value.kind !== "image" || !["generate", "edit", "text-to-image", "image-to-image"].includes(String(value.mode))) throw new PromptValidationError("图片生成模式无效");
    const count = readOptionalNumber(value.settings.count, "生成数量") ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 8) throw new PromptValidationError("生成数量必须是 1 到 8 的整数");
    const quality = readString(value.settings.quality, "生成质量", false);
    if (quality && quality !== "standard" && quality !== "high") throw new PromptValidationError("生成质量无效");
    const poseReference = readPoseReference(value.settings.poseReference);
    return {
      kind: "image",
      mode: value.mode === "image-to-image" || value.mode === "edit" ? "edit" : "generate",
      settings: {
        count,
        ...(quality ? { quality: quality as "standard" | "high" } : {}),
        referenceAssets: readReferenceAssets(value.settings.referenceAssets, value.settings.referenceAssetIds),
        ...(poseReference ? { poseReference } : {}),
      },
    };
  }

  if (value.kind !== "video" || !["text-to-video", "image-to-video", "video-to-video"].includes(String(value.mode))) throw new PromptValidationError("视频生成模式无效");
  if (value.settings.poseReference !== undefined) throw new PromptValidationError("视频提示词不支持动作控制");
  const referenceAssetIds = readStringArray(value.settings.referenceAssetIds, "参考素材");
  const durationSec = readOptionalNumber(value.settings.durationSec, "视频时长");
  if (!durationSec) throw new PromptValidationError("视频时长不能为空");
  const resolution = readString(value.settings.resolution, "视频分辨率", false);
  const motion = readString(value.settings.motion, "运动描述", false);
  const camera = readString(value.settings.camera, "镜头描述", false);
  const firstFrameAssetId = readString(value.settings.firstFrameAssetId, "首帧素材", false);
  const lastFrameAssetId = readString(value.settings.lastFrameAssetId, "尾帧素材", false);
  const fps = readOptionalNumber(value.settings.fps, "帧率");
  return {
    kind: "video",
    mode: value.mode as VideoGeneration["mode"],
    settings: { durationSec, ...(fps !== undefined ? { fps } : {}), ...(resolution ? { resolution } : {}), ...(motion ? { motion } : {}), ...(camera ? { camera } : {}), ...(firstFrameAssetId ? { firstFrameAssetId } : {}), ...(lastFrameAssetId ? { lastFrameAssetId } : {}), referenceAssetIds },
  };
}

function validateResults(value: unknown): PromptResult[] {
  if (!Array.isArray(value)) throw new PromptValidationError("生成结果必须是列表");
  return value.map((item, index) => {
    if (!isRecord(item) || (item.kind !== "image" && item.kind !== "video")) throw new PromptValidationError(`生成结果 ${index + 1} 格式无效`);
    const durationSec = readOptionalNumber(item.durationSec, "结果时长");
    const posterUrl = readString(item.posterUrl, "结果封面", false);
    const action = readString(item.action, "动作说明", false);
    const actionPrompt = readString(item.actionPrompt, "动作提示词", false);
    let file: PromptMediaFile | undefined;
    if (item.file !== undefined) {
      if (!isRecord(item.file)) throw new PromptValidationError(`生成结果 ${index + 1} 文件格式无效`);
      const fileName = readString(item.file.fileName, "结果文件名");
      if (basename(fileName) !== fileName || fileName === "." || fileName === "..") throw new PromptValidationError("结果文件名无效");
      const mimeType = readString(item.file.mimeType, "结果文件类型");
      if (!mimeType.startsWith(`${item.kind}/`)) throw new PromptValidationError("结果文件类型与媒体类型不匹配");
      const byteSize = readOptionalNumber(item.file.byteSize, "结果文件大小");
      if (!byteSize || !Number.isInteger(byteSize)) throw new PromptValidationError("结果文件大小必须是正整数");
      file = { fileName, mimeType, byteSize };
    }
    const url = readString(item.url, "结果外部地址", false);
    if (file && url) throw new PromptValidationError("生成结果文件和外部地址只能选择一种");
    if (!file && !url) throw new PromptValidationError("生成结果必须包含文件或外部地址");
    if (url.startsWith("/generated/")) throw new PromptValidationError("旧生成目录地址必须先迁移为文件记录");
    let execution: PromptResult["execution"];
    if (item.execution !== undefined) {
      if (!isRecord(item.execution)) throw new PromptValidationError(`生成结果 ${index + 1} 执行记录格式无效`);
      const resolvedSize = readString(item.execution.resolvedSize, "实际尺寸", false);
      const quality = readString(item.execution.quality, "结果质量", false);
      if (quality && quality !== "standard" && quality !== "high") throw new PromptValidationError("结果质量无效");
      execution = {
        provider: readString(item.execution.provider, "供应商"),
        model: readString(item.execution.model, "模型"),
        ...(resolvedSize ? { resolvedSize } : {}),
        ...(quality ? { quality: quality as "standard" | "high" } : {}),
      };
    }
    let provenance: PromptResultProvenance | undefined;
    if (item.provenance !== undefined) {
      if (!isRecord(item.provenance) || (item.provenance.type !== "user-upload" && item.provenance.type !== "model-generated")) {
        throw new PromptValidationError(`生成结果 ${index + 1} 结果来源无效`);
      }
      const originalFileName = readOptionalString(item.provenance.originalFileName, "结果来源原始文件名");
      provenance = { type: item.provenance.type, ...(originalFileName ? { originalFileName } : {}) };
    }
    return { id: readString(item.id, "结果编号"), kind: item.kind, ...(file ? { file } : { url }), ...(action ? { action } : {}), ...(actionPrompt ? { actionPrompt } : {}), ...(posterUrl ? { posterUrl } : {}), ...(durationSec !== undefined ? { durationSec } : {}), ...(execution ? { execution } : {}), ...(provenance ? { provenance } : {}), createdAt: readString(item.createdAt, "结果创建时间") };
  });
}

export function validatePromptInput(value: unknown): PromptInput {
  if (!isRecord(value)) throw new PromptValidationError("提示词数据格式无效");
  if (value.status !== "draft" && value.status !== "published") throw new PromptValidationError("状态只能是草稿或已发布");
  if (value.mediaType !== "image" && value.mediaType !== "video") throw new PromptValidationError("提示词类型只能是图片或视频");
  if (!isRecord(value.parameters)) throw new PromptValidationError("参数格式无效");
  if (!isRecord(value.example) || value.example.kind !== "gradient") throw new PromptValidationError("示例格式无效");

  const captureId = readOptionalString(value.captureId, "采集来源编号");
  const articleId = readOptionalString(value.articleId, "关联文章编号");
  const positiveZh = readOptionalString(value.positiveZh, "中文正向提示词");
  const negativeZh = readOptionalString(value.negativeZh, "中文负向提示词");
  const positive = readString(value.positive, "正向提示词", false);
  if (!positive && !positiveZh) throw new PromptValidationError("正向提示词或中文正向提示词不能为空");
  return {
    ...(captureId ? { captureId } : {}),
    ...(articleId ? { articleId } : {}),
    isFavorite: readBoolean(value.isFavorite, "收藏状态"),
    title: readString(value.title, "标题"),
    category: readString(value.category, "分类"),
    tags: readStringArray(value.tags, "标签"),
    status: value.status,
    mediaType: value.mediaType,
    ...(readOptionalString(value.model, "模型") ? { model: readOptionalString(value.model, "模型") } : {}),
    parameters: {
      ...(readOptionalString(value.parameters.aspectRatio, "画幅") ? { aspectRatio: readOptionalString(value.parameters.aspectRatio, "画幅") } : {}),
      ...(readOptionalString(value.parameters.styleHint ?? value.parameters.style, "风格提示") ? { styleHint: readOptionalString(value.parameters.styleHint ?? value.parameters.style, "风格提示") } : {}),
    },
    generation: validateGeneration(value.generation, value.mediaType),
    ...(positive ? { positive } : {}),
    negative: readString(value.negative, "负向提示词", false),
    ...(positiveZh !== undefined ? { positiveZh } : {}),
    ...(negativeZh !== undefined ? { negativeZh } : {}),
    sourceText: readString(value.sourceText, "采集原文", false),
    source: readString(value.source, "来源", false),
    note: readString(value.note, "备注", false),
    example: {
      kind: "gradient",
      theme: readString(value.example.theme, "示例主题"),
      caption: readString(value.example.caption, "示例说明"),
    },
    results: validateResults(value.results),
    projectIds: readStringArray(value.projectIds, "项目关联"),
  };
}

function stripLegacyStructure(value: unknown) {
  if (!isRecord(value)) return value;
  const prompt = { ...value };
  delete prompt.structure;
  if (!Array.isArray(prompt.versions)) return prompt;
  return {
    ...prompt,
    versions: prompt.versions.map((version) => {
      if (!isRecord(version)) return version;
      const cleanVersion = { ...version };
      delete cleanVersion.structure;
      return cleanVersion;
    }),
  };
}

function migratePromptLibrary(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.prompts)) return value;
  return { ...value, prompts: value.prompts.map(stripLegacyStructure) };
}

function validateLibrary(value: unknown): PromptLibrary {
  if (!isRecord(value) || !Array.isArray(value.prompts)) throw new Error("提示词资料库文件格式无效");
  return {
    prompts: value.prompts.map((rawPrompt) => {
      const prompt = stripLegacyStructure(rawPrompt);
      if (!isRecord(prompt)) return prompt as Prompt;
      const captureId = readOptionalString(prompt.captureId, "采集来源编号");
      const articleId = readOptionalString(prompt.articleId, "关联文章编号");
      const positiveZh = readOptionalString(prompt.positiveZh, "中文正向提示词");
      const negativeZh = readOptionalString(prompt.negativeZh, "中文负向提示词");
      // Older local fixtures and early libraries may be partial. Keep them readable;
      // complete prompt records are normalized to the current provider-neutral shape.
      let normalizedInput: Partial<PromptInput> = {};
      try {
        normalizedInput = validatePromptInput(prompt);
      } catch (error) {
        if (!(error instanceof PromptValidationError)) throw error;
      }
      return {
        ...prompt,
        ...normalizedInput,
        ...(captureId ? { captureId } : {}),
        ...(articleId ? { articleId } : {}),
        isFavorite: readBoolean(prompt.isFavorite, "收藏状态"),
        ...(positiveZh !== undefined ? { positiveZh } : {}),
        ...(negativeZh !== undefined ? { negativeZh } : {}),
        sourceText: readString(prompt.sourceText, "采集原文", false),
      } as Prompt;
    }),
  };
}

function promptRepository(storagePath: string) {
  return createJsonRepository<PromptLibrary>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ prompts: [] }),
    migrations: { 0: migratePromptLibrary },
    validate: validateLibrary,
    persistDefaultOnRead: true,
    persistMigrationsOnRead: true,
  });
}

export async function readPromptLibrary(storagePath = defaultStoragePath()): Promise<PromptLibrary> {
  return promptRepository(storagePath).read();
}

export async function getPrompt(id: string, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  return (await readPromptLibrary(storagePath)).prompts.find((prompt) => prompt.id === id);
}

export async function findPromptByCaptureId(captureId: string, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  return (await readPromptLibrary(storagePath)).prompts.find((prompt) => prompt.captureId === captureId);
}

function makeVersion(prompt: Pick<Prompt, "positive" | "negative" | "positiveZh" | "negativeZh" | "note" | "sourceText">): PromptVersion {
  return {
    id: randomUUID(),
    savedAt: new Date().toISOString(),
    ...(prompt.positive ? { positive: prompt.positive } : {}),
    negative: prompt.negative,
    ...(prompt.positiveZh !== undefined ? { positiveZh: prompt.positiveZh } : {}),
    ...(prompt.negativeZh !== undefined ? { negativeZh: prompt.negativeZh } : {}),
    note: prompt.note,
    sourceText: prompt.sourceText,
  };
}

export async function createPromptWithId(id: string, value: unknown, storagePath = defaultStoragePath()): Promise<Prompt> {
  const input = validatePromptInput(value);
  const promptId = id.trim();
  if (!promptId) throw new PromptValidationError("提示词编号不能为空");
  return promptRepository(storagePath).update((library) => {
    const now = new Date().toISOString();
    if (library.prompts.some((prompt) => prompt.id === promptId)) throw new PromptValidationError("提示词编号已存在");
    const prompt: Prompt = { id: promptId, ...input, createdAt: now, updatedAt: now, versions: [] };
    prompt.versions = [makeVersion(prompt)];
    library.prompts.unshift(prompt);
    return { value: library, result: prompt };
  });
}

export async function createPrompt(value: unknown, storagePath = defaultStoragePath()): Promise<Prompt> {
  return createPromptWithId(randomUUID(), value, storagePath);
}

export async function updatePrompt(id: string, value: unknown, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  const preservesProjectLinks = isRecord(value) && value.projectIds === undefined;
  const input = validatePromptInput(preservesProjectLinks ? { ...value, projectIds: [] } : value);
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    const updated: Prompt = {
      ...existing,
      ...input,
      projectIds: preservesProjectLinks ? existing.projectIds : input.projectIds,
      updatedAt: new Date().toISOString(),
      versions: [...existing.versions, makeVersion(existing)],
    };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function appendPromptResult(id: string, value: unknown, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  const [result] = validateResults([value]);
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    if (existing.results.some((item) => item.id === result.id)) throw new PromptValidationError("结果编号已存在");
    const updated: Prompt = { ...existing, results: [...existing.results, result], updatedAt: new Date().toISOString() };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function removePromptResult(id: string, resultId: string, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    const results = existing.results.filter((result) => result.id !== resultId);
    if (results.length === existing.results.length) return { value: library, result: undefined };

    const updated: Prompt = { ...existing, results, updatedAt: new Date().toISOString() };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function setPromptFavorite(id: string, isFavorite: boolean, storagePath = defaultStoragePath()): Promise<Prompt | undefined> {
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    const updated: Prompt = { ...existing, isFavorite, updatedAt: new Date().toISOString() };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function removePoseVariantReferences(poseId: string, variantId: string, storagePath = defaultStoragePath()): Promise<number> {
  return promptRepository(storagePath).update((library) => {
    let removed = 0;
    const prompts = library.prompts.map((prompt) => {
      if (prompt.generation.kind !== "image") return prompt;
      const reference = prompt.generation.settings.poseReference;
      if (reference?.poseId !== poseId || reference.variantId !== variantId) return prompt;
      const settings = { ...prompt.generation.settings };
      delete settings.poseReference;
      removed += 1;
      return {
        ...prompt,
        generation: { ...prompt.generation, settings },
        updatedAt: new Date().toISOString(),
      };
    });
    return { value: { ...library, prompts }, result: removed };
  });
}

export async function setPromptVideoProjectLink(id: string, projectId: string, linked: boolean, options: PromptAssociationWriteOptions = {}): Promise<Prompt | undefined> {
  const storagePath = options.storagePath || defaultStoragePath();
  const normalizedProjectId = readString(projectId, "视频项目编号");
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    const alreadyLinked = existing.projectIds.includes(normalizedProjectId);
    if (alreadyLinked === linked) return { value: library, result: existing };
    const projectIds = linked
      ? [...existing.projectIds, normalizedProjectId]
      : existing.projectIds.filter((item) => item !== normalizedProjectId);
    const updated: Prompt = { ...existing, projectIds, updatedAt: (options.now || (() => new Date().toISOString()))() };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function removeVideoProjectLinksFromPrompts(projectId: string, options: PromptAssociationWriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  await promptRepository(storagePath).transaction(async (library, commit) => {
    let changed = false;
    const prompts = library.prompts.map((prompt) => {
      if (!prompt.projectIds.includes(projectId)) return prompt;
      changed = true;
      return { ...prompt, projectIds: prompt.projectIds.filter((id) => id !== projectId) };
    });
    if (changed) await commit({ ...library, prompts });
  });
}

export async function setPromptArticleLink(id: string, articleId: string | undefined, options: PromptAssociationWriteOptions = {}): Promise<Prompt | undefined> {
  const storagePath = options.storagePath || defaultStoragePath();
  const normalizedArticleId = articleId === undefined ? undefined : readString(articleId, "关联文章编号");
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: undefined };

    const existing = library.prompts[index];
    if (existing.articleId === normalizedArticleId) return { value: library, result: existing };
    const updated: Prompt = { ...existing, articleId: normalizedArticleId, updatedAt: (options.now || (() => new Date().toISOString()))() };
    library.prompts[index] = updated;
    return { value: library, result: updated };
  });
}

export async function deletePrompt(id: string, storagePath = defaultStoragePath()) {
  return promptRepository(storagePath).update((library) => {
    const index = library.prompts.findIndex((prompt) => prompt.id === id);
    if (index === -1) return { value: library, result: false };
    library.prompts.splice(index, 1);
    return { value: library, result: true };
  });
}
