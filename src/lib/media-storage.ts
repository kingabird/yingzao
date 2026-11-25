import { basename, resolve, sep } from "node:path";

export const MEDIA_NAMESPACES = [
  "source-assets",
  "generated/prompts",
  "generated/articles",
  "generated/article-publications",
  "generated/pose-publications",
  "generated/video-projects",
  "digital-assets",
  "pose-assets",
  "deliverables/video-projects",
] as const;

export type MediaNamespace = typeof MEDIA_NAMESPACES[number];
export type MediaStorageKey = string & { readonly __mediaStorageKey: unique symbol };
export type VideoProjectMediaKind = "frames" | "output" | "documents";

const VIDEO_PROJECT_MEDIA_NAMESPACE = "video-projects";
const ALL_MEDIA_KEY_NAMESPACES = [...MEDIA_NAMESPACES, VIDEO_PROJECT_MEDIA_NAMESPACE] as const;

export class MediaStorageValidationError extends Error {}

function safeComponent(value: string, field: string) {
  const normalized = value.trim();
  if (!normalized || normalized === "." || normalized === ".." || basename(normalized) !== normalized || normalized.includes("\0")) {
    throw new MediaStorageValidationError(`${field}无效`);
  }
  return normalized;
}

function namespaceForKey(value: string) {
  return ALL_MEDIA_KEY_NAMESPACES.find((namespace) => value.startsWith(`${namespace}/`));
}

export function mediaRootPath() {
  return resolve(process.env.YINGZAO_MEDIA_PATH || resolve(process.cwd(), "data", "media"));
}

export function createMediaStorageKey(namespace: MediaNamespace, ownerId: string, fileName: string): MediaStorageKey {
  const owner = safeComponent(ownerId, "媒体所有者编号");
  const file = safeComponent(fileName, "媒体文件名");
  return `${namespace}/${owner}/${file}` as MediaStorageKey;
}

export function createVideoProjectMediaStorageKey(projectId: string, versionId: string, kind: VideoProjectMediaKind, fileName: string): MediaStorageKey {
  const project = safeComponent(projectId, "视频项目编号");
  const version = safeComponent(versionId, "视频项目版本编号");
  const file = safeComponent(fileName, "媒体文件名");
  return `${VIDEO_PROJECT_MEDIA_NAMESPACE}/${project}/${version}/${kind}/${file}` as MediaStorageKey;
}

export function resolveMediaStorageKey(value: string, root = mediaRootPath()) {
  const namespace = namespaceForKey(value);
  if (!namespace) throw new MediaStorageValidationError("媒体存储键无效");
  const components = value.slice(namespace.length + 1).split("/");
  const key = namespace === VIDEO_PROJECT_MEDIA_NAMESPACE
    ? components.length === 4 && (components[2] === "frames" || components[2] === "output" || components[2] === "documents")
      ? createVideoProjectMediaStorageKey(components[0], components[1], components[2], components[3])
      : undefined
    : components.length === 2
      ? createMediaStorageKey(namespace, components[0], components[1])
      : undefined;
  if (key !== value) throw new MediaStorageValidationError("媒体存储键无效");
  const normalizedRoot = resolve(root);
  const filePath = resolve(normalizedRoot, ...value.split("/"));
  if (!filePath.startsWith(`${normalizedRoot}${sep}`)) throw new MediaStorageValidationError("媒体存储键超出存储目录");
  return filePath;
}

export function mediaFileName(value: MediaStorageKey) {
  const namespace = namespaceForKey(value);
  if (!namespace) throw new MediaStorageValidationError("媒体存储键无效");
  const components = value.slice(namespace.length + 1).split("/");
  if (namespace === VIDEO_PROJECT_MEDIA_NAMESPACE) {
    if (components.length !== 4 || (components[2] !== "frames" && components[2] !== "output" && components[2] !== "documents")) throw new MediaStorageValidationError("媒体存储键无效");
    return safeComponent(components[3], "媒体文件名");
  }
  if (components.length !== 2) throw new MediaStorageValidationError("媒体存储键无效");
  return safeComponent(components[1], "媒体文件名");
}
