import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, extname } from "node:path";
import { getDigitalAssetReferenceFile } from "./digital-assets";
import { generatedPromptResultFilePath } from "./generated-prompt-results";
import { getPrompt } from "./prompts";
import { addVideoFrameSnapshot, getVideoProjectById, removeVideoFrameSnapshot, resolveVideoProjectFramePath, type VideoFrameRole, type VideoFrameSource, type VideoFrameSnapshot, videoProjectFramePath, videoProjectFrameUrl, VideoProjectValidationError } from "./video-projects";

export type VideoFrameSourceInput = {
  type: "digital-asset-reference" | "prompt-result";
  parentId: string;
  targetId: string;
};

export const MAX_VIDEO_FRAME_BYTES = 20 * 1024 * 1024;
type VideoFrameSnapshotOptions = { storagePath?: string; mediaRoot?: string; idFactory?: () => string; now?: () => string };

function safeExtension(fileName: string, mimeType: string) {
  const extension = extname(fileName).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"].includes(extension)) return extension === ".jpeg" ? ".jpg" : extension;
  if (mimeType === "image/jpeg") return ".jpg";
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "image/avif") return ".avif";
  if (mimeType === "image/gif") return ".gif";
  throw new VideoProjectValidationError("仅支持保存常用图片格式为关键帧");
}

async function resolveSource(source: VideoFrameSourceInput) {
  if (source.type === "digital-asset-reference") {
    const result = await getDigitalAssetReferenceFile(source.parentId, source.targetId);
    if (!result) throw new VideoProjectValidationError("未找到指定的数字资产参考图");
    return {
      filePath: result.filePath,
      fileName: result.reference.fileName,
      mimeType: result.reference.mimeType,
      label: `${result.asset.name} · ${result.reference.label}`,
      source: {
        type: source.type,
        parentId: source.parentId,
        targetId: source.targetId,
        originalUrl: `/api/digital-assets/${encodeURIComponent(source.parentId)}/references/${encodeURIComponent(source.targetId)}/file`,
      } satisfies VideoFrameSource,
    };
  }

  const prompt = await getPrompt(source.parentId);
  const result = prompt?.results.find((item) => item.id === source.targetId);
  if (!prompt || !result?.file || result.kind !== "image") throw new VideoProjectValidationError("未找到可保存的图片生成结果");
  return {
    filePath: generatedPromptResultFilePath(prompt.id, result.file.fileName),
    fileName: result.file.fileName,
    mimeType: result.file.mimeType,
    label: `${prompt.title} · 生成结果`,
    source: {
      type: source.type,
      parentId: source.parentId,
      targetId: source.targetId,
      originalUrl: `/api/prompts/${encodeURIComponent(source.parentId)}/results/${encodeURIComponent(source.targetId)}/file`,
    } satisfies VideoFrameSource,
  };
}

export async function saveVideoFrameSnapshot(input: {
  projectId: string;
  versionId?: string;
  shotId: string;
  role: VideoFrameRole;
  source: VideoFrameSourceInput;
  label?: string;
}, options: VideoFrameSnapshotOptions = {}) {
  const project = await getVideoProjectById(input.projectId, options.storagePath, input.versionId);
  if (!project) return undefined;
  if (!project.shots.some((shot) => shot.id === input.shotId)) return undefined;
  const resolved = await resolveSource(input.source);
  const sourceStats = await stat(resolved.filePath);
  if (!sourceStats.isFile()) throw new VideoProjectValidationError("关键帧来源不是文件");
  if (sourceStats.size > MAX_VIDEO_FRAME_BYTES) throw new VideoProjectValidationError("关键帧图片不能超过 20MB");
  const id = randomUUID();
  const extension = safeExtension(resolved.fileName, resolved.mimeType);
  const fileName = `${id}${extension}`;
  const versionId = project.activeVersionId!;
  const targetPath = videoProjectFramePath(project.id, fileName, options.mediaRoot, versionId === "version-a" ? undefined : versionId);
  const bytes = await readFile(resolved.filePath);
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, bytes);
  const frame: VideoFrameSnapshot = {
    id,
    label: input.label?.trim() || resolved.label,
    role: input.role,
    source: resolved.source,
    file: { fileName, mimeType: resolved.mimeType, byteSize: sourceStats.size },
    sha256: videoFrameChecksum(bytes),
    createdAt: new Date().toISOString(),
  };
  const validateSource = input.source.type === "digital-asset-reference" ? async () => {
    const { parentId, targetId } = input.source;
    if (!await getDigitalAssetReferenceFile(parentId, targetId)) {
      throw new VideoProjectValidationError("数字资产参考图已删除，请重新选择关键帧来源");
    }
  } : undefined;
  const updated = await commitFrameSnapshot(project.id, input.shotId, { ...frame, ...(versionId === "version-a" ? {} : { storageVersionId: versionId }) }, targetPath, { ...options, versionId, validateSource });
  return { project: updated, frame: { ...frame, url: videoProjectFrameUrl(project.id, input.shotId, frame.id, versionId) } };
}

export function videoFrameChecksum(value: Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

async function commitFrameSnapshot(
  projectId: string,
  shotId: string,
  frame: VideoFrameSnapshot,
  filePath: string,
  options: VideoFrameSnapshotOptions & { versionId?: string; validateSource?: () => Promise<void> } = {},
) {
  try {
    const updated = await addVideoFrameSnapshot(projectId, shotId, frame, options);
    if (!updated) throw new VideoProjectValidationError("保存关键帧时未找到镜头");
    return updated;
  } catch (error) {
    await unlink(filePath).catch(() => undefined);
    throw error;
  }
}

export async function saveUploadedVideoFrameSnapshot(input: {
  projectId: string;
  versionId?: string;
  shotId: string;
  role: VideoFrameRole;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  label?: string;
}, options: VideoFrameSnapshotOptions = {}) {
  const project = await getVideoProjectById(input.projectId, options.storagePath, input.versionId);
  if (!project) return undefined;
  if (!project.shots.some((shot) => shot.id === input.shotId)) return undefined;
  if (!input.mimeType.startsWith("image/")) throw new VideoProjectValidationError("关键帧必须是图片");
  if (!input.bytes.byteLength) throw new VideoProjectValidationError("关键帧图片不能为空");
  if (input.bytes.byteLength > MAX_VIDEO_FRAME_BYTES) throw new VideoProjectValidationError("关键帧图片不能超过 20MB");
  const id = (options.idFactory || randomUUID)();
  const extension = safeExtension(input.fileName, input.mimeType);
  const fileName = `${id}${extension}`;
  const versionId = project.activeVersionId!;
  const targetPath = videoProjectFramePath(project.id, fileName, options.mediaRoot, versionId === "version-a" ? undefined : versionId);
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, input.bytes);
  const frame: VideoFrameSnapshot = {
    id,
    label: input.label?.trim() || input.fileName.trim() || "上传图片",
    role: input.role,
    source: {
      type: "user-provided",
      parentId: "video-project-upload",
      targetId: id,
      originalUrl: `user-provided://video-project-upload/${encodeURIComponent(id)}`,
    },
    file: { fileName, mimeType: input.mimeType, byteSize: input.bytes.byteLength },
    sha256: videoFrameChecksum(input.bytes),
    createdAt: (options.now || (() => new Date().toISOString()))(), storageVersionId: versionId === "version-a" ? undefined : versionId,
  };
  const updated = await commitFrameSnapshot(project.id, input.shotId, frame, targetPath, { ...options, versionId });
  return { project: updated, frame: { ...frame, url: videoProjectFrameUrl(project.id, input.shotId, frame.id, versionId) } };
}

export async function deleteVideoFrameSnapshot(input: { projectId: string; versionId?: string; shotId: string; frameId: string }, options: VideoFrameSnapshotOptions = {}) {
  const removed = await removeVideoFrameSnapshot(input.projectId, input.shotId, input.frameId, { ...options, versionId: input.versionId });
  if (!removed) return undefined;
  const activeStorageVersionId = input.versionId === "version-a" ? undefined : input.versionId;
  if (removed.frame.storageVersionId === activeStorageVersionId) {
    const targetPath = await resolveVideoProjectFramePath(removed.project.id, removed.frame.file.fileName, options.mediaRoot, removed.frame.storageVersionId);
    await unlink(targetPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
  return removed;
}

/** Imports a file the user explicitly supplied in the current conversation. */
export async function saveUserProvidedVideoFrameSnapshot(input: {
  projectId: string;
  shotId: string;
  role: VideoFrameRole;
  filePath: string;
  fileName: string;
  mimeType: string;
  label: string;
  sourceId: string;
}) {
  const project = await getVideoProjectById(input.projectId);
  if (!project) return undefined;
  if (!project.shots.some((shot) => shot.id === input.shotId)) return undefined;
  if (!input.mimeType.startsWith("image/")) throw new VideoProjectValidationError("关键帧必须是图片");
  const info = await stat(input.filePath);
  if (!info.isFile()) throw new VideoProjectValidationError("用户提供的关键帧不是文件");
  if (info.size > MAX_VIDEO_FRAME_BYTES) throw new VideoProjectValidationError("关键帧图片不能超过 20MB");
  const id = randomUUID();
  const extension = safeExtension(input.fileName, input.mimeType);
  const fileName = `${id}${extension}`;
  const bytes = await readFile(input.filePath);
  const targetPath = videoProjectFramePath(project.id, fileName);
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, bytes);
  const frame: VideoFrameSnapshot = {
    id,
    label: input.label.trim(),
    role: input.role,
    source: {
      type: "user-provided",
      parentId: "conversation",
      targetId: input.sourceId,
      originalUrl: `user-provided://conversation/${encodeURIComponent(input.sourceId)}`,
    },
    file: { fileName, mimeType: input.mimeType, byteSize: info.size },
    sha256: videoFrameChecksum(bytes),
    createdAt: new Date().toISOString(),
  };
  const updated = await commitFrameSnapshot(project.id, input.shotId, frame, targetPath);
  return { project: updated, frame: { ...frame, url: videoProjectFrameUrl(project.id, input.shotId, frame.id) } };
}
