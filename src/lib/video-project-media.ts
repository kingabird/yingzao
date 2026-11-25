import { access } from "node:fs/promises";
import { dirname } from "node:path";
import {
  createMediaStorageKey,
  createVideoProjectMediaStorageKey,
  mediaRootPath,
  resolveMediaStorageKey,
} from "./media-storage";

function videoProjectStorageVersionId(versionId?: string) {
  return versionId || "version-a";
}

export function videoProjectFramePath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  const key = createVideoProjectMediaStorageKey(projectId, videoProjectStorageVersionId(versionId), "frames", fileName);
  return resolveMediaStorageKey(key, root);
}

export function videoProjectDocumentImagePath(projectId: string, documentId: string, fileName: string, root = mediaRootPath()) {
  const key = createVideoProjectMediaStorageKey(projectId, documentId, "documents", fileName);
  return resolveMediaStorageKey(key, root);
}

export async function resolveVideoProjectDocumentImagePath(projectId: string, documentId: string, fileName: string, root = mediaRootPath()) {
  return videoProjectDocumentImagePath(projectId, documentId, fileName, root);
}

export function videoProjectDocumentImageUrl(projectId: string, documentId: string, imageId: string) {
  return `/api/video-projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(imageId)}/file`;
}

export function videoProjectOutputPath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  const key = createVideoProjectMediaStorageKey(projectId, videoProjectStorageVersionId(versionId), "output", fileName);
  return resolveMediaStorageKey(key, root);
}

export function videoProjectFolderPath(projectId: string, root = mediaRootPath()) {
  return dirname(dirname(dirname(videoProjectFramePath(projectId, ".folder", root))));
}

export function legacyVideoProjectFramePath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  const ownerId = versionId ? `${projectId}--version-${versionId}` : projectId;
  const key = createMediaStorageKey("generated/video-projects", ownerId, fileName);
  return resolveMediaStorageKey(key, root);
}

export function legacyVideoProjectOutputPath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  const ownerId = versionId ? `${projectId}--version-${versionId}` : projectId;
  const key = createMediaStorageKey("deliverables/video-projects", ownerId, fileName);
  return resolveMediaStorageKey(key, root);
}

async function resolveExistingVideoProjectMediaPath(currentPath: string, legacyPath: string) {
  try {
    await access(currentPath);
    return currentPath;
  } catch {
    try {
      await access(legacyPath);
      return legacyPath;
    } catch {
      return currentPath;
    }
  }
}

export function resolveVideoProjectFramePath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  return resolveExistingVideoProjectMediaPath(
    videoProjectFramePath(projectId, fileName, root, versionId),
    legacyVideoProjectFramePath(projectId, fileName, root, versionId),
  );
}

export function resolveVideoProjectOutputPath(projectId: string, fileName: string, root = mediaRootPath(), versionId?: string) {
  return resolveExistingVideoProjectMediaPath(
    videoProjectOutputPath(projectId, fileName, root, versionId),
    legacyVideoProjectOutputPath(projectId, fileName, root, versionId),
  );
}

export function videoProjectOutputUrl(projectId: string, versionId?: string) {
  const query = versionId ? `?version=${encodeURIComponent(versionId)}` : "";
  return `/api/video-projects/${encodeURIComponent(projectId)}/output/file${query}`;
}

export function videoProjectFrameUrl(projectId: string, shotId: string, frameId: string, versionId?: string) {
  const query = versionId ? `?version=${encodeURIComponent(versionId)}` : "";
  return `/api/video-projects/${encodeURIComponent(projectId)}/shots/${encodeURIComponent(shotId)}/frames/${encodeURIComponent(frameId)}/file${query}`;
}
