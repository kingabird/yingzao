import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname } from "node:path";
import { getVideoProjectById, removeVideoProjectOutput, resolveVideoProjectOutputPath, setVideoProjectOutput, videoProjectOutputPath, VideoProjectValidationError, type VideoProjectOutput } from "./video-projects";

export const MAX_VIDEO_PROJECT_OUTPUT_BYTES = 500 * 1024 * 1024;
const VIDEO_MIME_EXTENSIONS = { "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov" } as const;
type VideoProjectOutputOptions = { storagePath?: string; mediaRoot?: string; idFactory?: () => string; now?: () => string };

function outputExtension(fileName: string, mimeType: string) {
  const extension = extname(fileName).toLowerCase();
  if (mimeType === "video/mp4" && extension === ".mp4") return extension;
  if (mimeType === "video/webm" && extension === ".webm") return extension;
  if (mimeType === "video/quicktime" && extension === ".mov") return extension;
  const fallback = VIDEO_MIME_EXTENSIONS[mimeType as keyof typeof VIDEO_MIME_EXTENSIONS];
  if (!fallback) throw new VideoProjectValidationError("仅支持 MP4、WebM 或 MOV 视频");
  return fallback;
}

function outputFileName(value: string) {
  const name = basename(value.trim());
  if (!name || name === "." || name === "..") throw new VideoProjectValidationError("项目成片文件名无效");
  return name;
}

export async function saveUploadedVideoProjectOutput(input: { projectId: string; versionId?: string; fileName: string; mimeType: string; bytes: Uint8Array }, options: VideoProjectOutputOptions = {}) {
  const originalFileName = outputFileName(input.fileName);
  const extension = outputExtension(originalFileName, input.mimeType);
  if (!input.bytes.byteLength) throw new VideoProjectValidationError("项目成片不能为空");
  if (input.bytes.byteLength > MAX_VIDEO_PROJECT_OUTPUT_BYTES) throw new VideoProjectValidationError("项目成片不能超过 500MB");
  const project = await getVideoProjectById(input.projectId, options.storagePath, input.versionId);
  if (!project) return undefined;
  const id = (options.idFactory || randomUUID)();
  const fileName = `${id}${extension}`;
  const versionId = project.activeVersionId!;
  const targetPath = videoProjectOutputPath(project.id, fileName, options.mediaRoot, versionId === "version-a" ? undefined : versionId);
  const output: VideoProjectOutput = {
    id,
    label: originalFileName,
    source: { type: "user-provided", originalFileName },
    file: { fileName, mimeType: input.mimeType, byteSize: input.bytes.byteLength },
    sha256: createHash("sha256").update(input.bytes).digest("hex"),
    createdAt: (options.now || (() => new Date().toISOString()))(), storageVersionId: versionId === "version-a" ? undefined : versionId,
  };
  await mkdir(dirname(targetPath), { recursive: true });
  await writeFile(targetPath, input.bytes);
  const updated = await setVideoProjectOutput(project.id, output, { ...options, versionId }).catch(async (error) => {
    await unlink(targetPath).catch(() => undefined);
    throw error;
  });
  if (!updated) {
    await unlink(targetPath).catch(() => undefined);
    return undefined;
  }
  if (project.outputVideo?.file.fileName && project.outputVideo.file.fileName !== fileName) {
    await unlink(await resolveVideoProjectOutputPath(project.id, project.outputVideo.file.fileName, options.mediaRoot, project.outputVideo.storageVersionId)).catch(() => undefined);
  }
  return { project: updated, output: updated.outputVideo! };
}

export async function deleteVideoProjectOutput(input: { projectId: string; versionId?: string }, options: VideoProjectOutputOptions = {}) {
  const removed = await removeVideoProjectOutput(input.projectId, { ...options, versionId: input.versionId });
  if (!removed) return undefined;
  await unlink(await resolveVideoProjectOutputPath(removed.project.id, removed.output.file.fileName, options.mediaRoot, removed.output.storageVersionId)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  return removed;
}
