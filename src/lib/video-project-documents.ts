import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, extname } from "node:path";
import {
  addVideoProjectDocument,
  getVideoProjectById,
  videoProjectDocumentImagePath,
  videoProjectDocumentImageUrl,
  VideoProjectValidationError,
  type VideoProjectDocument,
  type VideoProjectDocumentImage,
} from "./video-projects";

export const MAX_VIDEO_PROJECT_DOCUMENT_IMAGE_BYTES = 20 * 1024 * 1024;

type DocumentImageInput = {
  label: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
};

type VideoProjectDocumentOptions = {
  storagePath?: string;
  mediaRoot?: string;
  idFactory?: () => string;
  now?: () => string;
};

function requiredText(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized) throw new VideoProjectValidationError(`${field}不能为空`);
  return normalized;
}

function imageExtension(fileName: string, mimeType: string) {
  if (!mimeType.startsWith("image/")) throw new VideoProjectValidationError("文档图片必须是图片");
  const extension = extname(fileName).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"].includes(extension)) return extension === ".jpeg" ? ".jpg" : extension;
  if (mimeType === "image/jpeg") return ".jpg";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/avif") return ".avif";
  if (mimeType === "image/gif") return ".gif";
  throw new VideoProjectValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 文档图片");
}

function documentImage(input: DocumentImageInput, now: string): VideoProjectDocumentImage {
  const id = randomUUID();
  const extension = imageExtension(input.fileName, input.mimeType);
  if (!input.bytes.byteLength) throw new VideoProjectValidationError("文档图片不能为空");
  if (input.bytes.byteLength > MAX_VIDEO_PROJECT_DOCUMENT_IMAGE_BYTES) throw new VideoProjectValidationError("文档图片不能超过 20MB");
  return {
    id,
    label: requiredText(input.label, "文档图片名称"),
    file: { fileName: `${id}${extension}`, mimeType: input.mimeType, byteSize: input.bytes.byteLength },
    sha256: createHash("sha256").update(input.bytes).digest("hex"),
    createdAt: now,
  };
}

export async function saveUploadedVideoProjectDocument(
  input: { projectId: string; title: string; body: string; images: DocumentImageInput[] },
  options: VideoProjectDocumentOptions = {},
) {
  const project = await getVideoProjectById(input.projectId, options.storagePath);
  if (!project) return undefined;
  const now = (options.now || (() => new Date().toISOString()))();
  const document: VideoProjectDocument = {
    id: (options.idFactory || randomUUID)(),
    title: requiredText(input.title, "文档标题"),
    body: requiredText(input.body, "文档正文"),
    images: input.images.map((image) => documentImage(image, now)),
    createdAt: now,
    updatedAt: now,
  };
  const imagePaths: string[] = [];
  try {
    for (const [index, image] of document.images.entries()) {
      const targetPath = videoProjectDocumentImagePath(project.id, document.id, image.file.fileName, options.mediaRoot);
      await mkdir(dirname(targetPath), { recursive: true });
      await writeFile(targetPath, input.images[index]!.bytes);
      imagePaths.push(targetPath);
    }
    const updated = await addVideoProjectDocument(project.id, document, options);
    if (!updated) throw new VideoProjectValidationError("保存文档时未找到视频项目");
    return {
      project: updated,
      document: {
        ...document,
        images: document.images.map((image) => ({ ...image, url: videoProjectDocumentImageUrl(project.id, document.id, image.id) })),
      },
      imagePaths,
    };
  } catch (error) {
    await Promise.all(imagePaths.map((path) => unlink(path).catch(() => undefined)));
    throw error;
  }
}
