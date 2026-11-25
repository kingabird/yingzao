import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createPromptImageAsset, deleteAsset } from "./assets";
import { createPromptWithId, deletePrompt, type Prompt } from "./prompts";

export type ArchiveImageFile = { name: string; type: string; bytes: Uint8Array };
export type ActionGroupArchiveInput = {
  title: string;
  category?: string;
  tags?: string[];
  basePositiveZh: string;
  sourceText: string;
  note?: string;
  referenceImage: ArchiveImageFile;
  actions: Array<{ label: string; prompt?: string; image: ArchiveImageFile }>;
};

export type ActionGroupArchiveOptions = {
  storagePath?: string;
  assetRoot?: string;
  mediaRoot?: string;
  promptId?: string;
  now?: Date;
};

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function text(value: string, field: string) {
  const result = value.trim();
  if (!result) throw new Error(`${field}不能为空`);
  return result;
}

function imageExtension(file: ArchiveImageFile, field: string) {
  const extension = extensions[file.type];
  if (!extension || !file.bytes.byteLength) throw new Error(`${field}必须是有效图片`);
  return extension;
}

function dateStamp(now: Date) {
  return now.toISOString().slice(0, 10);
}

export async function archiveActionGroup(input: ActionGroupArchiveInput, options: ActionGroupArchiveOptions = {}): Promise<Prompt> {
  const title = text(input.title, "标题");
  const basePositiveZh = text(input.basePositiveZh, "基础提示词");
  const sourceText = text(input.sourceText, "来源原文");
  if (!input.actions.length) throw new Error("至少需要一条动作");
  imageExtension(input.referenceImage, "人物参考图");

  const promptId = options.promptId ?? randomUUID();
  const now = options.now ?? new Date();
  const mediaRoot = options.mediaRoot ?? join(process.cwd(), "data", "media");
  const resultsRoot = join(mediaRoot, "generated", "prompts");
  const stagingDirectory = join(resultsRoot, `.pending-${promptId}`);
  const finalDirectory = join(resultsRoot, promptId);
  const actions = input.actions.map((entry, index) => ({
    label: text(entry.label, `第 ${index + 1} 条动作`),
    prompt: text(entry.prompt ?? entry.label, `第 ${index + 1} 条动作提示词`),
    image: entry.image,
    extension: imageExtension(entry.image, `第 ${index + 1} 张图片`),
  }));

  await mkdir(resultsRoot, { recursive: true });
  await mkdir(stagingDirectory, { recursive: false });
  let referenceId: string | undefined;
  let promptCreated = false;

  try {
    const results = await Promise.all(actions.map(async (entry, index) => {
      const fileName = `${dateStamp(now)}-action-${String(index + 1).padStart(2, "0")}.${entry.extension}`;
      await writeFile(join(stagingDirectory, fileName), entry.image.bytes);
      return {
        id: randomUUID(),
        kind: "image" as const,
        file: { fileName, mimeType: entry.image.type, byteSize: entry.image.bytes.byteLength },
        action: entry.label,
        actionPrompt: entry.prompt,
        createdAt: now.toISOString(),
      };
    }));

    const reference = await createPromptImageAsset(promptId, input.referenceImage, options.assetRoot);
    referenceId = reference.id;
    const prompt = await createPromptWithId(promptId, {
      isFavorite: false,
      title,
      category: input.category?.trim() || "未分类",
      tags: input.tags?.map((tag) => tag.trim()).filter(Boolean) ?? [],
      status: "draft",
      mediaType: "image",
      parameters: { aspectRatio: "2:3", styleHint: "动作组归档" },
      generation: { kind: "image", mode: "edit", settings: { count: 1, referenceAssets: [{ assetId: reference.id, role: "character" }] } },
      positiveZh: basePositiveZh,
      negative: "",
      sourceText,
      source: "一次性动作组归档",
      note: input.note?.trim() || `${actions.length} 条动作使用同一基础提示词与人物参考图归档。`,
      example: { kind: "gradient", theme: "warm-ivory", caption: `${actions.length} 个已归档动作` },
      results,
      projectIds: [],
    }, options.storagePath);
    promptCreated = true;
    await rename(stagingDirectory, finalDirectory);
    return prompt;
  } catch (error) {
    await rm(stagingDirectory, { recursive: true, force: true });
    if (promptCreated) await deletePrompt(promptId, options.storagePath);
    if (referenceId) await deleteAsset(referenceId, options.assetRoot);
    throw error;
  }
}

export async function archivedActionGroupFiles(prompt: Prompt, mediaRoot = join(process.cwd(), "data", "media")) {
  return Promise.all(prompt.results.map((result) => {
    if (!result.file) throw new Error("动作组结果缺少本地文件");
    return stat(join(mediaRoot, "generated", "prompts", prompt.id, result.file.fileName));
  }));
}
