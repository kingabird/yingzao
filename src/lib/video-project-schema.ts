import { basename } from "node:path";

export const VIDEO_ASPECT_RATIOS = ["9:16", "16:9", "1:1"] as const;
export type VideoAspectRatio = (typeof VIDEO_ASPECT_RATIOS)[number];
export type VideoFrameRole = "first-frame" | "last-frame" | "reference";
export type VideoFrameSource = {
  type: "digital-asset-reference" | "prompt-result" | "user-provided";
  parentId: string;
  targetId: string;
  originalUrl: string;
};

export type VideoFrameSnapshot = {
  id: string;
  label: string;
  role: VideoFrameRole;
  source: VideoFrameSource;
  file: { fileName: string; mimeType: string; byteSize: number };
  sha256: string;
  createdAt: string;
  storageVersionId?: string;
};

export type VideoShot = {
  id: string;
  order: number;
  sceneId: string;
  title: string;
  durationSec: number;
  purpose: string;
  actionEmotion: string;
  camera: string;
  sound: string;
  prompt: string;
  negativePrompt: string;
  frames: VideoFrameSnapshot[];
};

export type VideoScene = {
  id: string;
  order: number;
  title: string;
  setting: string;
  timeOfDay: string;
};

export type VideoProjectOutput = {
  id: string;
  label: string;
  source: { type: "user-provided"; originalFileName: string };
  file: { fileName: string; mimeType: string; byteSize: number };
  sha256: string;
  createdAt: string;
  storageVersionId?: string;
};

export type VideoProjectDocumentImage = {
  id: string;
  label: string;
  file: { fileName: string; mimeType: string; byteSize: number };
  sha256: string;
  createdAt: string;
};

export type VideoProjectDocument = {
  id: string;
  title: string;
  body: string;
  images: VideoProjectDocumentImage[];
  createdAt: string;
  updatedAt: string;
};

export type VideoProjectVersion = {
  id: string;
  name: string;
  note: string;
  parentVersionId?: string;
  aspectRatio: VideoAspectRatio;
  targetDurationSec: number;
  scenes: VideoScene[];
  shots: VideoShot[];
  outputVideo?: VideoProjectOutput;
  createdAt: string;
  updatedAt: string;
};

export type VideoProject = {
  id: string;
  slug: string;
  href: string;
  title: string;
  brief: string;
  aspectRatio: VideoAspectRatio;
  targetDurationSec: number;
  scenes: VideoScene[];
  shots: VideoShot[];
  outputVideo?: VideoProjectOutput;
  documents?: VideoProjectDocument[];
  versions?: VideoProjectVersion[];
  currentVersionId?: string;
  activeVersionId?: string;
  archivedAt?: string;
  deleting?: true;
  createdAt: string;
  updatedAt: string;
};

export type VideoProjectListItem = VideoProject & {
  shotCount: number;
  durationSec: number;
  progress: number;
  updatedLabel: string;
};

export type VideoProjectInput = {
  title: string;
  brief: string;
  aspectRatio?: VideoAspectRatio;
  targetDurationSec?: number;
};

export type VideoProjectUpdate = Pick<VideoProjectInput, "title" | "brief"> & {
  aspectRatio: VideoAspectRatio;
  targetDurationSec: number;
  scenes: VideoScene[];
  shots: VideoShot[];
};

export type VideoReviewIssue = { code: string; label: string; detail: string };
export type VideoProjectReview = { ready: boolean; totalDurationSec: number; issues: VideoReviewIssue[] };

export class VideoProjectValidationError extends Error {}

export function requiredText(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new VideoProjectValidationError(`${field}不能为空`);
  return value.trim();
}

function optionalText(value: unknown, field: string) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new VideoProjectValidationError(`${field}必须是文本`);
  return value.trim();
}

export function defaultVideoScene(): VideoScene {
  return { id: "scene-1", order: 1, title: "未分场", setting: "", timeOfDay: "" };
}

export function positiveInteger(value: unknown, field: string, maximum = 900) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new VideoProjectValidationError(`${field}必须是 1 到 ${maximum} 的整数`);
  }
  return value;
}

export function normalizeAspectRatio(value: unknown): VideoAspectRatio {
  if (typeof value !== "string" || !VIDEO_ASPECT_RATIOS.includes(value as VideoAspectRatio)) {
    throw new VideoProjectValidationError("画幅比例无效");
  }
  return value as VideoAspectRatio;
}

export function normalizeVideoScenes(value: unknown): VideoScene[] {
  if (value === undefined) return [defaultVideoScene()];
  if (!Array.isArray(value) || !value.length) throw new VideoProjectValidationError("场次必须至少保留一场");
  const ids = new Set<string>();
  const orders = new Set<number>();
  return value
    .map((raw, index) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw new VideoProjectValidationError(`场次 ${index + 1} 格式无效`);
      }
      const scene = raw as Record<string, unknown>;
      const id = requiredText(scene.id, "场次编号");
      const order = positiveInteger(scene.order, "场次顺序", 200);
      if (ids.has(id) || orders.has(order)) throw new VideoProjectValidationError("场次编号或顺序重复");
      ids.add(id);
      orders.add(order);
      return {
        id,
        order,
        title: requiredText(scene.title, "场次标题"),
        setting: optionalText(scene.setting, "场景"),
        timeOfDay: optionalText(scene.timeOfDay, "时间"),
      };
    })
    .sort((a, b) => a.order - b.order);
}

export function normalizeFrame(value: unknown, shotId: string, index: number): VideoFrameSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new VideoProjectValidationError(`镜头 ${index + 1} 的关键帧格式无效`);
  }
  const item = value as Record<string, unknown>;
  const role = item.role;
  if (role !== "first-frame" && role !== "last-frame" && role !== "reference") {
    throw new VideoProjectValidationError("关键帧角色无效");
  }
  if (!item.source || typeof item.source !== "object" || Array.isArray(item.source)) {
    throw new VideoProjectValidationError("关键帧来源无效");
  }
  if (!item.file || typeof item.file !== "object" || Array.isArray(item.file)) {
    throw new VideoProjectValidationError("关键帧文件无效");
  }
  const source = item.source as Record<string, unknown>;
  const file = item.file as Record<string, unknown>;
  const sourceType = source.type;
  if (sourceType !== "digital-asset-reference" && sourceType !== "prompt-result" && sourceType !== "user-provided") {
    throw new VideoProjectValidationError("关键帧来源类型无效");
  }
  const fileName = requiredText(file.fileName, "关键帧文件名");
  if (basename(fileName) !== fileName || fileName === "." || fileName === "..") {
    throw new VideoProjectValidationError("关键帧文件名无效");
  }
  const mimeType = requiredText(file.mimeType, "关键帧文件类型");
  if (!mimeType.startsWith("image/")) throw new VideoProjectValidationError("关键帧必须是图片");
  const storageVersionId = typeof item.storageVersionId === "string" && item.storageVersionId.trim() ? item.storageVersionId.trim() : undefined;
  return {
    id: requiredText(item.id, "关键帧编号"),
    label: requiredText(item.label, "关键帧名称"),
    role,
    source: {
      type: sourceType,
      parentId: requiredText(source.parentId, "关键帧来源父级编号"),
      targetId: requiredText(source.targetId, "关键帧来源编号"),
      originalUrl: requiredText(source.originalUrl, "关键帧来源地址"),
    },
    file: { fileName, mimeType, byteSize: positiveInteger(file.byteSize, "关键帧文件大小", 100 * 1024 * 1024) },
    sha256: requiredText(item.sha256, "关键帧内容哈希"),
    createdAt: requiredText(item.createdAt, "关键帧保存时间"),
    ...(storageVersionId ? { storageVersionId } : {}),
  };
}

export function normalizeOutputVideo(value: unknown): VideoProjectOutput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new VideoProjectValidationError("项目成片格式无效");
  const item = value as Record<string, unknown>;
  if (!item.source || typeof item.source !== "object" || Array.isArray(item.source)) throw new VideoProjectValidationError("项目成片来源无效");
  if (!item.file || typeof item.file !== "object" || Array.isArray(item.file)) throw new VideoProjectValidationError("项目成片文件无效");
  const source = item.source as Record<string, unknown>;
  const file = item.file as Record<string, unknown>;
  const fileName = requiredText(file.fileName, "项目成片文件名");
  if (basename(fileName) !== fileName || fileName === "." || fileName === "..") throw new VideoProjectValidationError("项目成片文件名无效");
  const mimeType = requiredText(file.mimeType, "项目成片文件类型");
  if (!mimeType.startsWith("video/")) throw new VideoProjectValidationError("项目成片必须是视频");
  if (source.type !== "user-provided") throw new VideoProjectValidationError("项目成片来源类型无效");
  const storageVersionId = typeof item.storageVersionId === "string" && item.storageVersionId.trim() ? item.storageVersionId.trim() : undefined;
  return {
    id: requiredText(item.id, "项目成片编号"),
    label: requiredText(item.label, "项目成片名称"),
    source: { type: "user-provided", originalFileName: requiredText(source.originalFileName, "项目成片原始文件名") },
    file: { fileName, mimeType, byteSize: positiveInteger(file.byteSize, "项目成片文件大小", 500 * 1024 * 1024) },
    sha256: requiredText(item.sha256, "项目成片内容哈希"),
    createdAt: requiredText(item.createdAt, "项目成片保存时间"),
    ...(storageVersionId ? { storageVersionId } : {}),
  };
}

function normalizeDocumentImage(value: unknown): VideoProjectDocumentImage {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new VideoProjectValidationError("项目文档图片格式无效");
  const item = value as Record<string, unknown>;
  if (!item.file || typeof item.file !== "object" || Array.isArray(item.file)) throw new VideoProjectValidationError("项目文档图片文件格式无效");
  const file = item.file as Record<string, unknown>;
  const fileName = requiredText(file.fileName, "项目文档图片文件名");
  if (basename(fileName) !== fileName || fileName === "." || fileName === "..") throw new VideoProjectValidationError("项目文档图片文件名无效");
  const mimeType = requiredText(file.mimeType, "项目文档图片文件类型");
  if (!mimeType.startsWith("image/")) throw new VideoProjectValidationError("项目文档图片必须是图片");
  return {
    id: requiredText(item.id, "项目文档图片编号"),
    label: requiredText(item.label, "项目文档图片名称"),
    file: { fileName, mimeType, byteSize: positiveInteger(file.byteSize, "项目文档图片文件大小", 20 * 1024 * 1024) },
    sha256: requiredText(item.sha256, "项目文档图片内容哈希"),
    createdAt: requiredText(item.createdAt, "项目文档图片保存时间"),
  };
}

export function normalizeVideoProjectDocument(value: unknown): VideoProjectDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new VideoProjectValidationError("项目文档格式无效");
  const item = value as Record<string, unknown>;
  const images = Array.isArray(item.images)
    ? item.images.map(normalizeDocumentImage)
    : (() => {
        throw new VideoProjectValidationError("项目文档图片必须是列表");
      })();
  const imageIds = new Set(images.map((image) => image.id));
  if (imageIds.size !== images.length) throw new VideoProjectValidationError("项目文档图片编号重复");
  return {
    id: requiredText(item.id, "项目文档编号"),
    title: requiredText(item.title, "项目文档标题"),
    body: requiredText(item.body, "项目文档正文"),
    images,
    createdAt: requiredText(item.createdAt, "项目文档创建时间"),
    updatedAt: requiredText(item.updatedAt, "项目文档更新时间"),
  };
}

function normalizeVideoProjectDocuments(value: unknown): VideoProjectDocument[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new VideoProjectValidationError("项目文档必须是列表");
  const documents = value.map(normalizeVideoProjectDocument);
  const ids = new Set(documents.map((document) => document.id));
  if (ids.size !== documents.length) throw new VideoProjectValidationError("项目文档编号重复");
  return documents;
}

function normalizeVersion(value: unknown, index: number): VideoProjectVersion {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new VideoProjectValidationError(`项目版本 ${index + 1} 格式无效`);
  const item = value as Record<string, unknown>;
  const scenes = normalizeVideoScenes(item.scenes);
  return {
    id: requiredText(item.id, "版本编号"),
    name: requiredText(item.name, "版本名称"),
    note: optionalText(item.note, "版本说明"),
    parentVersionId: typeof item.parentVersionId === "string" && item.parentVersionId.trim() ? item.parentVersionId.trim() : undefined,
    aspectRatio: normalizeAspectRatio(item.aspectRatio),
    targetDurationSec: positiveInteger(item.targetDurationSec, "目标时长", 900),
    scenes,
    shots: normalizeVideoShots(item.shots || [], scenes[0].id),
    outputVideo: item.outputVideo === undefined ? undefined : normalizeOutputVideo(item.outputVideo),
    createdAt: requiredText(item.createdAt, "版本创建时间"),
    updatedAt: requiredText(item.updatedAt, "版本更新时间"),
  };
}

export function exposeVersion(project: VideoProject, version: VideoProjectVersion): VideoProject {
  return {
    ...project,
    aspectRatio: version.aspectRatio,
    targetDurationSec: version.targetDurationSec,
    scenes: version.scenes,
    shots: version.shots,
    outputVideo: version.outputVideo,
    activeVersionId: version.id,
  };
}

export function normalizeProject(raw: unknown): VideoProject {
  const item = raw as VideoProject;
  const legacyScenes = normalizeVideoScenes(item.scenes);
  const legacyVersion: VideoProjectVersion = {
    id: "version-a",
    name: "版本 A",
    note: "",
    aspectRatio: normalizeAspectRatio(item.aspectRatio),
    targetDurationSec: positiveInteger(item.targetDurationSec, "目标时长", 900),
    scenes: legacyScenes,
    shots: normalizeVideoShots(item.shots || [], legacyScenes[0].id),
    outputVideo: item.outputVideo === undefined ? undefined : normalizeOutputVideo(item.outputVideo),
    createdAt: requiredText(item.createdAt, "项目创建时间"),
    updatedAt: requiredText(item.updatedAt, "项目更新时间"),
  };
  const versions = Array.isArray(item.versions) && item.versions.length ? item.versions.map(normalizeVersion) : [legacyVersion];
  const ids = new Set(versions.map((version) => version.id));
  if (ids.size !== versions.length) throw new VideoProjectValidationError("版本编号重复");
  const currentVersionId = typeof item.currentVersionId === "string" && ids.has(item.currentVersionId) ? item.currentVersionId : versions[0].id;
  const activeVersionId = typeof item.activeVersionId === "string" && ids.has(item.activeVersionId) ? item.activeVersionId : currentVersionId;
  const active = versions.find((version) => version.id === activeVersionId)!;
  return exposeVersion(
    {
      ...item,
      href: `/videos/${item.slug}`,
      documents: normalizeVideoProjectDocuments(item.documents),
      versions,
      currentVersionId,
      activeVersionId,
      archivedAt: optionalText(item.archivedAt, "项目归档时间") || undefined,
      deleting: item.deleting === true ? true : undefined,
      createdAt: legacyVersion.createdAt,
      updatedAt: item.updatedAt,
    },
    active,
  );
}

export function normalizeVideoShots(value: unknown, defaultSceneId = "scene-1"): VideoShot[] {
  if (!Array.isArray(value)) throw new VideoProjectValidationError("镜头必须是列表");
  const shotIds = new Set<string>();
  const orders = new Set<number>();
  return value
    .map((raw, index) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new VideoProjectValidationError(`镜头 ${index + 1} 格式无效`);
      const shot = raw as Record<string, unknown>;
      const id = requiredText(shot.id, "镜头编号");
      const order = positiveInteger(shot.order, "镜头顺序", 200);
      if (shotIds.has(id) || orders.has(order)) throw new VideoProjectValidationError("镜头编号或顺序重复");
      shotIds.add(id);
      orders.add(order);
      const rawFrames = shot.frames === undefined ? [] : shot.frames;
      if (!Array.isArray(rawFrames)) throw new VideoProjectValidationError("镜头关键帧必须是列表");
      const frames = rawFrames.map((frame, frameIndex) => normalizeFrame(frame, id, frameIndex));
      const frameIds = new Set(frames.map((frame) => frame.id));
      if (frameIds.size !== frames.length) throw new VideoProjectValidationError("关键帧编号重复");
      return {
        id,
        order,
        sceneId: typeof shot.sceneId === "string" && shot.sceneId.trim() ? shot.sceneId.trim() : defaultSceneId,
        title: requiredText(shot.title, "镜头标题"),
        durationSec: positiveInteger(shot.durationSec, "镜头时长", 120),
        purpose: optionalText(shot.purpose, "镜头目的"),
        actionEmotion: optionalText(shot.actionEmotion, "人物动作与情绪"),
        camera: optionalText(shot.camera, "镜头语言"),
        sound: optionalText(shot.sound, "声音提示"),
        prompt: optionalText(shot.prompt, "视频提示词"),
        negativePrompt: optionalText(shot.negativePrompt, "负面提示词"),
        frames,
      };
    })
    .sort((a, b) => a.order - b.order);
}

export function validateShotScenes(shots: VideoShot[], scenes: VideoScene[]) {
  const sceneIds = new Set(scenes.map((scene) => scene.id));
  if (shots.some((shot) => !sceneIds.has(shot.sceneId))) throw new VideoProjectValidationError("镜头所属场次无效");
}
