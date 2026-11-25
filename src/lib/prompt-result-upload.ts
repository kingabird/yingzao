import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { generatedPromptResultFilePath } from "./generated-prompt-results";
import { mediaRootPath } from "./media-storage";
import { appendPromptResult, getPrompt, type Prompt, type PromptResult } from "./prompts";

const uploadedImageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;
const maxUploadedImageBytes = 20 * 1024 * 1024;

export class PromptResultUploadError extends Error {
  constructor(message: string, readonly code: "invalid-file" | "prompt-not-found") {
    super(message);
  }
}

export function validatePromptResultImage(file: { name: string; type: string; size: number }) {
  const extension = uploadedImageTypes[file.type as keyof typeof uploadedImageTypes];
  if (!extension) throw new PromptResultUploadError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片", "invalid-file");
  if (!file.size) throw new PromptResultUploadError("图片文件不能为空", "invalid-file");
  if (file.size > maxUploadedImageBytes) throw new PromptResultUploadError("图片不能超过 20 MB", "invalid-file");
  return { extension, mimeType: file.type };
}

type AppendPromptResult = (id: string, value: unknown, storagePath?: string) => Promise<Prompt | undefined>;

type PromptResultUploadOptions = {
  promptStoragePath?: string;
  mediaRoot?: string;
  resultIdFactory?: () => string;
  now?: () => string;
  appendResult?: AppendPromptResult;
  writePending?: (path: string, bytes: Uint8Array) => Promise<void>;
};

export async function createUploadedPromptResult(
  promptId: string,
  file: { name: string; type: string; bytes: Uint8Array },
  options: PromptResultUploadOptions = {},
): Promise<PromptResult> {
  const normalizedPromptId = promptId.trim();
  if (!normalizedPromptId || !await getPrompt(normalizedPromptId, options.promptStoragePath)) {
    throw new PromptResultUploadError("没有找到这个提示词", "prompt-not-found");
  }

  const validated = validatePromptResultImage({ name: file.name, type: file.type, size: file.bytes.byteLength });
  const resultId = (options.resultIdFactory || randomUUID)();
  const fileName = `${resultId}.${validated.extension}`;
  const mediaRoot = options.mediaRoot || mediaRootPath();
  const finalPath = generatedPromptResultFilePath(normalizedPromptId, fileName, mediaRoot);
  const pendingPath = `${finalPath}.${randomUUID()}.pending`;
  const originalFileName = basename(file.name.trim()) || "上传图片";
  const result: PromptResult = {
    id: resultId,
    kind: "image",
    file: { fileName, mimeType: validated.mimeType, byteSize: file.bytes.byteLength },
    provenance: { type: "user-upload", originalFileName },
    createdAt: (options.now || (() => new Date().toISOString()))(),
  };

  await mkdir(dirname(finalPath), { recursive: true });
  try {
    await (options.writePending || writeFile)(pendingPath, file.bytes);
    await rename(pendingPath, finalPath);
    const updated = await (options.appendResult || appendPromptResult)(normalizedPromptId, result, options.promptStoragePath);
    if (!updated) throw new PromptResultUploadError("没有找到这个提示词", "prompt-not-found");
    return result;
  } catch (error) {
    await rm(pendingPath, { force: true });
    await rm(finalPath, { force: true });
    throw error;
  }
}
