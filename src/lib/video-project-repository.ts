import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createJsonRepository } from "./json-repository";
import { reviewVideoProject } from "./video-project-review";
import {
  defaultVideoScene,
  exposeVersion,
  normalizeAspectRatio,
  normalizeFrame,
  normalizeOutputVideo,
  normalizeProject,
  normalizeVideoProjectDocument,
  normalizeVideoScenes,
  normalizeVideoShots,
  positiveInteger,
  requiredText,
  validateShotScenes,
  VideoProjectValidationError,
  type VideoFrameSnapshot,
  type VideoProject,
  type VideoProjectDocument,
  type VideoProjectInput,
  type VideoProjectListItem,
  type VideoProjectOutput,
  type VideoProjectUpdate,
  type VideoProjectVersion,
  type VideoShot,
} from "./video-project-schema";

type VideoProjectStore = { projects: VideoProject[] };
type WriteOptions = { storagePath?: string; now?: () => string; versionId?: string };
type CreateOptions = WriteOptions & { idFactory?: () => string };

function defaultStoragePath() {
  return process.env.YINGZAO_VIDEO_PROJECTS_PATH || join(process.cwd(), "data", "video-projects.json");
}

function makeSlug(title: string, id: string) {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || `video-${id.slice(0, 8)}`;
}

function uniqueSlug(base: string, projects: VideoProject[]) {
  if (!projects.some((project) => project.slug === base)) return base;
  let index = 2;
  while (projects.some((project) => project.slug === `${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

function validateStore(value: unknown): VideoProjectStore {
  if (!value || typeof value !== "object" || !Array.isArray((value as Partial<VideoProjectStore>).projects)) {
    throw new VideoProjectValidationError("视频项目资料库格式无效");
  }
  return { projects: (value as VideoProjectStore).projects.map(normalizeProject) };
}

function repository(storagePath: string) {
  return createJsonRepository<VideoProjectStore>({
    storagePath,
    schemaVersion: 1,
    defaultValue: () => ({ projects: [] }),
    migrations: { 0: (value) => value },
    validate: validateStore,
  });
}

function readStore(storagePath: string) {
  return repository(storagePath).read();
}

function updateStore<T>(
  storagePath: string,
  operation: (store: VideoProjectStore) => Promise<{ value: VideoProjectStore; result: T }> | { value: VideoProjectStore; result: T },
) {
  return repository(storagePath).update(operation);
}

function listItem(project: VideoProject): VideoProjectListItem {
  const review = reviewVideoProject(project);
  const frameCoverage = project.shots.filter((shot) => shot.frames.length > 0).length;
  const progress = project.shots.length
    ? Math.round((frameCoverage / project.shots.length) * 55 + (review.ready ? 45 : 0))
    : 0;
  return {
    ...project,
    shotCount: project.shots.length,
    durationSec: review.totalDurationSec,
    progress,
    updatedLabel: new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(project.updatedAt)),
  };
}

export async function readVideoProjects(storagePath = defaultStoragePath(), { includeDeleting = false } = {}) {
  return (await readStore(storagePath)).projects
    .filter((project) => includeDeleting || !project.deleting)
    .map(listItem)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getVideoProject(slug: string, storagePath = defaultStoragePath(), versionId?: string) {
  const project = (await readStore(storagePath)).projects.find((item) => item.slug === slug && !item.deleting);
  return project ? selectVideoProjectVersion(project, versionId) : undefined;
}

export function selectVideoProjectVersion(project: VideoProject, versionId?: string) {
  const selectedId = versionId || project.currentVersionId;
  const version = project.versions?.find((item) => item.id === selectedId);
  return version ? exposeVersion(project, version) : undefined;
}

export async function getVideoProjectById(id: string, storagePath = defaultStoragePath(), versionId?: string) {
  const project = (await readStore(storagePath)).projects.find((item) => item.id === id && !item.deleting);
  return project ? selectVideoProjectVersion(project, versionId) : undefined;
}

export function withVideoProjectsLocked<T>(operation: (projects: VideoProject[]) => Promise<T>, storagePath = defaultStoragePath()) {
  return repository(storagePath).transaction(({ projects }) => operation(projects));
}

export function withVideoProjectLinkTarget<T>(id: string, operation: () => Promise<T>, storagePath = defaultStoragePath()) {
  // Keep link creation and deletion ordered across the independent repositories.
  return repository(storagePath).transaction(({ projects }) =>
    projects.some((project) => project.id === id && !project.deleting) ? operation() : Promise.resolve(undefined),
  );
}

export async function setVideoProjectArchived(id: string, archived: boolean, options: WriteOptions = {}) {
  return updateStore(options.storagePath || defaultStoragePath(), (store) => {
    const project = store.projects.find((item) => item.id === id && !item.deleting);
    if (!project) return { value: store, result: undefined };
    if (Boolean(project.archivedAt) === archived) return { value: store, result: listItem(project) };
    const now = (options.now || (() => new Date().toISOString()))();
    const updated = { ...project, archivedAt: archived ? now : undefined, updatedAt: now };
    const projects = store.projects.map((item) => item.id === id ? updated : item);
    return { value: { projects }, result: listItem(updated) };
  });
}

export async function markVideoProjectForDeletion(id: string, storagePath = defaultStoragePath()) {
  return repository(storagePath).transaction(async ({ projects }, commit) => {
    const project = projects.find((item) => item.id === id);
    if (!project) return false;
    if (!project.deleting) {
      await commit({ projects: projects.map((item) => item.id === id ? { ...item, deleting: true } : item) });
    }
    return true;
  });
}

export async function finishVideoProjectDeletion(
  id: string,
  cleanup: (project: VideoProject) => Promise<void>,
  storagePath = defaultStoragePath(),
) {
  return repository(storagePath).transaction(async ({ projects }, commit) => {
    const project = projects.find((item) => item.id === id && item.deleting);
    if (!project) return;
    await cleanup(project);
    await commit({ projects: projects.filter((item) => item.id !== id) });
  });
}

export async function createVideoProject(input: VideoProjectInput, options: CreateOptions = {}): Promise<VideoProject> {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const title = requiredText(input.title, "项目名称");
    const brief = requiredText(input.brief, "项目简介");
    const aspectRatio = input.aspectRatio === undefined ? "9:16" : normalizeAspectRatio(input.aspectRatio);
    const targetDurationSec = input.targetDurationSec === undefined ? 15 : positiveInteger(input.targetDurationSec, "目标时长", 900);
    const id = (options.idFactory || randomUUID)();
    const now = (options.now || (() => new Date().toISOString()))();
    const slug = uniqueSlug(makeSlug(title, id), store.projects);
    const scenes = [defaultVideoScene()];
    const version: VideoProjectVersion = {
      id: "version-a",
      name: "版本 A",
      note: "",
      aspectRatio,
      targetDurationSec,
      scenes,
      shots: [],
      createdAt: now,
      updatedAt: now,
    };
    const project: VideoProject = {
      id,
      slug,
      href: `/videos/${slug}`,
      title,
      brief,
      aspectRatio,
      targetDurationSec,
      scenes,
      shots: [],
      documents: [],
      versions: [version],
      currentVersionId: version.id,
      activeVersionId: version.id,
      createdAt: now,
      updatedAt: now,
    };
    return { value: { projects: [...store.projects, project] }, result: project };
  });
}

export async function updateVideoProject(id: string, input: VideoProjectUpdate, options: WriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  const normalizedId = requiredText(id, "项目编号");
  const title = requiredText(input.title, "项目名称");
  const brief = requiredText(input.brief, "项目简介");
  const aspectRatio = normalizeAspectRatio(input.aspectRatio);
  const targetDurationSec = positiveInteger(input.targetDurationSec, "目标时长", 900);
  const scenes = normalizeVideoScenes(input.scenes);
  const shots = normalizeVideoShots(input.shots, scenes[0].id);
  validateShotScenes(shots, scenes);
  return updateStore(storagePath, (store) => {
    const index = store.projects.findIndex((project) => project.id === normalizedId && !project.deleting);
    if (index < 0) return { value: store, result: undefined };
    const project = store.projects[index];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const now = (options.now || (() => new Date().toISOString()))();
    const version = { ...project.versions![versionIndex], aspectRatio, targetDurationSec, scenes, shots, updatedAt: now };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const updated = exposeVersion(
      { ...project, title, brief, versions, currentVersionId: project.currentVersionId, updatedAt: now },
      version,
    );
    const projects = [...store.projects];
    projects[index] = updated;
    return { value: { projects }, result: updated };
  });
}

export async function createVideoProjectVersion(
  projectId: string,
  input: { fromVersionId: string; name?: string; note?: string },
  options: CreateOptions = {},
) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const index = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (index < 0) return { value: store, result: undefined };
    const project = store.projects[index];
    const parent = project.versions!.find((version) => version.id === input.fromVersionId);
    if (!parent) return { value: store, result: undefined };
    const now = (options.now || (() => new Date().toISOString()))();
    const id = (options.idFactory || randomUUID)();
    const name = input.name?.trim() || `版本 ${String.fromCharCode(65 + project.versions!.length)}`;
    if (project.versions!.some((version) => version.name === name)) throw new VideoProjectValidationError("版本名称已存在");
    const version: VideoProjectVersion = {
      ...parent,
      id,
      name,
      note: input.note?.trim() || "",
      parentVersionId: parent.id,
      outputVideo: undefined,
      scenes: parent.scenes.map((scene) => ({ ...scene })),
      shots: parent.shots.map((shot) => ({
        ...shot,
        id: (options.idFactory || randomUUID)(),
        frames: shot.frames.map((frame) => ({
          ...frame,
          ...(frame.storageVersionId || parent.id !== "version-a"
            ? { storageVersionId: frame.storageVersionId || parent.id }
            : {}),
        })),
      })),
      createdAt: now,
      updatedAt: now,
    };
    const updated = exposeVersion({ ...project, versions: [...project.versions!, version], updatedAt: now }, version);
    const projects = [...store.projects];
    projects[index] = updated;
    return { value: { projects }, result: updated };
  });
}

export async function addVideoProjectDocument(projectId: string, document: VideoProjectDocument, options: WriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const index = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (index < 0) return { value: store, result: undefined };
    const project = store.projects[index];
    const normalized = normalizeVideoProjectDocument(document);
    if ((project.documents || []).some((item) => item.id === normalized.id)) {
      throw new VideoProjectValidationError("项目文档编号已存在");
    }
    const updated = {
      ...project,
      documents: [...(project.documents || []), normalized],
      updatedAt: (options.now || (() => new Date().toISOString()))(),
    };
    const projects = [...store.projects];
    projects[index] = updated;
    return { value: { projects }, result: selectVideoProjectVersion(updated, updated.activeVersionId) };
  });
}

export async function getVideoProjectDocument(projectId: string, documentId: string, storagePath = defaultStoragePath()) {
  const project = (await readStore(storagePath)).projects.find((item) => item.id === projectId && !item.deleting);
  const document = project?.documents?.find((item) => item.id === documentId);
  return project && document ? { project, document } : undefined;
}

export async function getVideoProjectDocumentImage(
  projectId: string,
  documentId: string,
  imageId: string,
  storagePath = defaultStoragePath(),
) {
  const result = await getVideoProjectDocument(projectId, documentId, storagePath);
  const image = result?.document.images.find((item) => item.id === imageId);
  return result && image ? { ...result, image } : undefined;
}

export async function setCurrentVideoProjectVersion(projectId: string, versionId: string, options: WriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const index = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (index < 0) return { value: store, result: undefined };
    const project = store.projects[index];
    const version = project.versions!.find((item) => item.id === versionId);
    if (!version) return { value: store, result: undefined };
    const updated = exposeVersion(
      { ...project, currentVersionId: version.id, updatedAt: (options.now || (() => new Date().toISOString()))() },
      version,
    );
    const projects = [...store.projects];
    projects[index] = updated;
    return { value: { projects }, result: updated };
  });
}

export async function addVideoShot(
  projectId: string,
  input: Omit<VideoShot, "id" | "order" | "sceneId" | "frames"> & {
    id?: string;
    order?: number;
    sceneId?: string;
    frames?: VideoFrameSnapshot[];
  },
  options: CreateOptions = {},
) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const index = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (index < 0) return { value: store, result: undefined };
    const project = store.projects[index];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const active = project.versions![versionIndex];
    const order = input.order || Math.max(0, ...active.shots.map((shot) => shot.order)) + 1;
    const shot = normalizeVideoShots(
      [{ ...input, id: input.id || (options.idFactory || randomUUID)(), order, frames: input.frames || [] }],
      active.scenes[0].id,
    )[0];
    validateShotScenes([shot], active.scenes);
    const now = (options.now || (() => new Date().toISOString()))();
    const version = {
      ...active,
      shots: [...active.shots, shot].sort((a, b) => a.order - b.order),
      updatedAt: now,
    };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const updated = exposeVersion({ ...project, versions, updatedAt: now }, version);
    const projects = [...store.projects];
    projects[index] = updated;
    return { value: { projects }, result: updated };
  });
}

export async function addVideoFrameSnapshot(
  projectId: string,
  shotId: string,
  frame: VideoFrameSnapshot,
  options: WriteOptions & { validateSource?: () => Promise<void> } = {},
) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, async (store) => {
    const projectIndex = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (projectIndex < 0) return { value: store, result: undefined };
    const project = store.projects[projectIndex];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const active = project.versions![versionIndex];
    const shotIndex = active.shots.findIndex((shot) => shot.id === shotId);
    if (shotIndex < 0) return { value: store, result: undefined };
    await options.validateSource?.();
    const normalized = normalizeFrame(frame, shotId, 0);
    const shot = active.shots[shotIndex];
    if (shot.frames.some((item) => item.id === normalized.id)) throw new VideoProjectValidationError("关键帧编号已存在");
    const shots = [...active.shots];
    shots[shotIndex] = { ...shot, frames: [...shot.frames, normalized] };
    const now = (options.now || (() => new Date().toISOString()))();
    const version = { ...active, shots, updatedAt: now };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const projects = [...store.projects];
    projects[projectIndex] = exposeVersion({ ...project, versions, updatedAt: now }, version);
    return { value: { projects }, result: projects[projectIndex] };
  });
}

export async function removeVideoFrameSnapshot(
  projectId: string,
  shotId: string,
  frameId: string,
  options: WriteOptions = {},
) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const projectIndex = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (projectIndex < 0) return { value: store, result: undefined };
    const project = store.projects[projectIndex];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const active = project.versions![versionIndex];
    const shotIndex = active.shots.findIndex((shot) => shot.id === shotId);
    if (shotIndex < 0) return { value: store, result: undefined };
    const shot = active.shots[shotIndex];
    const frame = shot.frames.find((item) => item.id === frameId);
    if (!frame) return { value: store, result: undefined };
    const shots = [...active.shots];
    shots[shotIndex] = { ...shot, frames: shot.frames.filter((item) => item.id !== frameId) };
    const now = (options.now || (() => new Date().toISOString()))();
    const version = { ...active, shots, updatedAt: now };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const updated = exposeVersion({ ...project, versions, updatedAt: now }, version);
    const projects = [...store.projects];
    projects[projectIndex] = updated;
    return { value: { projects }, result: { project: updated, frame } };
  });
}

export async function setVideoProjectOutput(
  projectId: string,
  outputVideo: VideoProjectOutput,
  options: WriteOptions = {},
) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const projectIndex = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (projectIndex < 0) return { value: store, result: undefined };
    const project = store.projects[projectIndex];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const now = (options.now || (() => new Date().toISOString()))();
    const version = {
      ...project.versions![versionIndex],
      outputVideo: normalizeOutputVideo({
        ...outputVideo,
        storageVersionId: outputVideo.storageVersionId || (versionId === "version-a" ? undefined : versionId),
      }),
      updatedAt: now,
    };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const updated = exposeVersion({ ...project, versions, updatedAt: now }, version);
    const projects = [...store.projects];
    projects[projectIndex] = updated;
    return { value: { projects }, result: updated };
  });
}

export async function removeVideoProjectOutput(projectId: string, options: WriteOptions = {}) {
  const storagePath = options.storagePath || defaultStoragePath();
  return updateStore(storagePath, (store) => {
    const projectIndex = store.projects.findIndex((project) => project.id === projectId && !project.deleting);
    if (projectIndex < 0) return { value: store, result: undefined };
    const project = store.projects[projectIndex];
    const versionId = options.versionId || project.currentVersionId!;
    const versionIndex = project.versions!.findIndex((version) => version.id === versionId);
    if (versionIndex < 0) return { value: store, result: undefined };
    const active = project.versions![versionIndex];
    if (!active.outputVideo) return { value: store, result: undefined };
    const { outputVideo, ...withoutOutput } = active;
    const now = (options.now || (() => new Date().toISOString()))();
    const version = { ...withoutOutput, updatedAt: now };
    const versions = [...project.versions!];
    versions[versionIndex] = version;
    const updated = exposeVersion({ ...project, versions, updatedAt: now }, version);
    const projects = [...store.projects];
    projects[projectIndex] = updated;
    return { value: { projects }, result: { project: updated, output: outputVideo } };
  });
}

export async function getVideoProjectFrame(
  projectId: string,
  shotId: string,
  frameId: string,
  storagePath = defaultStoragePath(),
  versionId?: string,
) {
  const project = await getVideoProjectById(projectId, storagePath, versionId);
  const shot = project?.shots.find((item) => item.id === shotId);
  const frame = shot?.frames.find((item) => item.id === frameId);
  return project && shot && frame ? { project, shot, frame } : undefined;
}

export async function getVideoProjectOutput(
  projectId: string,
  storagePath = defaultStoragePath(),
  versionId?: string,
) {
  const project = await getVideoProjectById(projectId, storagePath, versionId);
  return project?.outputVideo ? { project, output: project.outputVideo } : undefined;
}
