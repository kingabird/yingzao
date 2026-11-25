import { stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import { generatedPromptResultFilePath } from "./generated-prompt-results";
import { promptResultMediaUrl } from "./prompt-assets";
import { readPromptLibrary } from "./prompts";
import { DigitalAssetValidationError, MAX_DIGITAL_ASSET_IMAGE_BYTES, type DigitalAssetSource } from "./digital-assets";

export type DigitalAssetSourceRequest =
  { type: "prompt-result"; promptId: string; resultId: string };

export type DigitalAssetSourceOptions = {
  mediaRoot?: string;
  promptStoragePath?: string;
  projectStoragePath?: string;
};

const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;

const extensionTypes: Record<string, keyof typeof imageTypes> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function opaqueId(value: unknown) {
  if (typeof value !== "string" || !value.trim() || basename(value) !== value || value === "." || value === "..") {
    throw new DigitalAssetValidationError("来源编号无效");
  }
  return value.trim();
}

export function parseDigitalAssetSource(value: unknown): DigitalAssetSourceRequest {
  if (!isRecord(value)) throw new DigitalAssetValidationError("资产来源格式无效");
  if (value.type === "prompt-result") return { type: value.type, promptId: opaqueId(value.promptId), resultId: opaqueId(value.resultId) };
  throw new DigitalAssetValidationError("资产来源类型无效");
}

export function validateDigitalAssetImage(file: { name: string; type: string; size: number }) {
  const extension = imageTypes[file.type as keyof typeof imageTypes];
  if (!extension) throw new DigitalAssetValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片");
  if (!file.size) throw new DigitalAssetValidationError("参考图不能为空");
  if (file.size > MAX_DIGITAL_ASSET_IMAGE_BYTES) throw new DigitalAssetValidationError("参考图不能超过 20 MB");
  return { extension, mimeType: file.type as keyof typeof imageTypes };
}

function mimeTypeForPath(filePath: string) {
  const mimeType = extensionTypes[extname(filePath).toLowerCase()];
  if (!mimeType) throw new DigitalAssetValidationError("来源文件不是支持的图片格式");
  return mimeType;
}

async function ensureReadableImage(filePath: string) {
  const info = await stat(filePath).catch(() => undefined);
  if (!info?.isFile()) throw new DigitalAssetValidationError("来源图片文件不存在");
  validateDigitalAssetImage({ name: basename(filePath), type: mimeTypeForPath(filePath), size: info.size });
}

export async function resolveDigitalAssetSource(source: DigitalAssetSourceRequest, options: DigitalAssetSourceOptions = {}) {
  if (source.type === "prompt-result") {
    const prompt = (await readPromptLibrary(options.promptStoragePath)).prompts.find((item) => item.id === source.promptId);
    const result = Array.isArray(prompt?.results) ? prompt.results.find((item) => item.id === source.resultId && item.kind === "image") : undefined;
    if (!result?.file) throw new DigitalAssetValidationError("未找到可入库的提示词图片结果");
    let filePath: string;
    try {
      filePath = generatedPromptResultFilePath(source.promptId, result.file.fileName, options.mediaRoot);
    } catch {
      throw new DigitalAssetValidationError("提示词来源文件名无效");
    }
    await ensureReadableImage(filePath);
    const originalUrl = promptResultMediaUrl(source.promptId, result);
    return {
      filePath,
      fileName: basename(filePath),
      mimeType: mimeTypeForPath(filePath),
      originalUrl,
      label: result.action || "提示词生成结果",
      source: { type: "prompt-result", parentId: source.promptId, targetId: source.resultId, originalUrl } satisfies DigitalAssetSource,
    };
  }

  throw new DigitalAssetValidationError("此来源需要私有集成支持");
}
