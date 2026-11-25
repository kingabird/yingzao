import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { getPoseVariantFile, type PoseVariant } from "./pose-assets";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";

export type PosePublicationPlatform = "xiaohongshu" | "douyin";
export type PosePublicationState = "prepared" | "opening" | "filling" | "awaiting-confirmation" | "failed";
export type PosePublicationImage = Pick<PoseVariant, "id" | "fileName" | "mimeType" | "byteSize"> & { sequence: number };
export type PosePublication = {
  id: string; poseId: string; platform: PosePublicationPlatform; sourceUpdatedAt: string; contentHash: string;
  mode: "image"; payload: { title: string; text: string; sourceUrl: string; images: PosePublicationImage[] };
  state: PosePublicationState; error: string; createdAt: string; updatedAt: string;
};
type StoredPosePublication = PosePublication & { handoffTokenHash: string; handoffExpiresAt: string };
type PosePublicationStore = { publications: StoredPosePublication[] };
export type PosePublicationOptions = { poseStoragePath?: string; publicationsStoragePath?: string; mediaRoot?: string; idFactory?: () => string; tokenFactory?: () => string; now?: () => string };
export class PosePublicationValidationError extends Error {}
export class PosePublicationAuthorizationError extends Error {}

const queues = new Map<string, Promise<void>>();
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const states: Record<PosePublicationState, readonly PosePublicationState[]> = { prepared: ["opening", "failed"], opening: ["filling", "failed"], filling: ["awaiting-confirmation", "failed"], "awaiting-confirmation": ["opening", "failed"], failed: ["opening"] };
const TTL = 10 * 60 * 1000;
const RETENTION = 72 * 60 * 60 * 1000;

function defaults(options: PosePublicationOptions = {}) { return { poseStoragePath: options.poseStoragePath || process.env.YINGZAO_POSE_ASSETS_PATH || join(process.cwd(), "data", "pose-assets.json"), publicationsStoragePath: options.publicationsStoragePath || process.env.YINGZAO_POSE_PUBLICATIONS_PATH || join(process.cwd(), "data", "pose-publications.json"), mediaRoot: options.mediaRoot || mediaRootPath() }; }
function requiredId(value: string, field: string) { const id = typeof value === "string" ? value.trim() : ""; if (!id || basename(id) !== id || id === "." || id === "..") throw new PosePublicationValidationError(`${field}无效`); return id; }
function tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
function publicPublication(publication: StoredPosePublication): PosePublication { return { id: publication.id, poseId: publication.poseId, platform: publication.platform, sourceUpdatedAt: publication.sourceUpdatedAt, contentHash: publication.contentHash, mode: publication.mode, payload: publication.payload, state: publication.state, error: publication.error, createdAt: publication.createdAt, updatedAt: publication.updatedAt }; }
function imagePath(publicationId: string, fileName: string, root: string) { return resolveMediaStorageKey(createMediaStorageKey("generated/pose-publications", requiredId(publicationId, "发布任务编号"), requiredId(fileName, "发布图片文件名")), root); }
function lock<T>(path: string, operation: () => Promise<T>) { const prior = queues.get(path) || Promise.resolve(); const result = prior.then(operation, operation); queues.set(path, result.then(() => undefined, () => undefined)); return result; }
async function readStore(path: string): Promise<PosePublicationStore> { try { const parsed = JSON.parse(await readFile(path, "utf8")) as Partial<PosePublicationStore>; if (!Array.isArray(parsed.publications)) throw new PosePublicationValidationError("动作发布记录格式无效"); return { publications: parsed.publications as StoredPosePublication[] }; } catch (error) { if (error instanceof Error && "code" in error && error.code === "ENOENT") return { publications: [] }; throw error; } }
async function writeStore(path: string, store: PosePublicationStore) { await mkdir(dirname(path), { recursive: true }); const pending = `${path}.${randomUUID()}.pending`; await writeFile(pending, `${JSON.stringify(store, null, 2)}\n`, "utf8"); await rename(pending, path); }

async function snapshot(poseId: string, variantIds: string[], platform: PosePublicationPlatform, options: PosePublicationOptions) {
  const { poseStoragePath } = defaults(options);
  const normalizedPoseId = requiredId(poseId, "动作编号");
  const uniqueIds = [...new Set(variantIds.map((id) => requiredId(id, "动作视觉版本编号")))];
  if (!uniqueIds.length) throw new PosePublicationValidationError("发布前请至少选择一张动作图片");
  const files = await Promise.all(uniqueIds.map((variantId) => getPoseVariantFile(normalizedPoseId, variantId, { storagePath: poseStoragePath, mediaRoot: defaults(options).mediaRoot })));
  if (files.some((item) => !item)) throw new PosePublicationValidationError("所选动作图片不存在或不属于当前动作");
  const resolved = files as NonNullable<(typeof files)[number]>[];
  const pose = resolved[0].pose;
  if (pose.status !== "active") throw new PosePublicationValidationError("已归档动作不能发布");
  if (resolved.some((item) => item.pose.id !== pose.id || !imageTypes.has(item.variant.mimeType))) {
    const platformLabel = platform === "xiaohongshu" ? "小红书" : "抖音";
    throw new PosePublicationValidationError(`${platformLabel}图文仅支持 JPEG、PNG 或 WebP 图片`);
  }
  const images = resolved.map(({ variant }) => ({ id: variant.id, fileName: variant.fileName, mimeType: variant.mimeType, byteSize: variant.byteSize, sequence: 0 })).map((image, index) => ({ ...image, sequence: index + 1 }));
  const text = [pose.summary, pose.tags.length ? pose.tags.map((tag) => `#${tag}`).join(" ") : ""].filter(Boolean).join("\n\n");
  const payload = { title: pose.name, text: text || pose.name, sourceUrl: "", images };
  return { pose, files: resolved, payload, contentHash: createHash("sha256").update(JSON.stringify(payload)).digest("hex") };
}

async function prepare(platform: PosePublicationPlatform, poseId: string, variantIds: string[], options: PosePublicationOptions = {}) {
  const paths = defaults(options);
  return lock(paths.publicationsStoragePath, async () => {
    const prepared = await snapshot(poseId, variantIds, platform, options);
    const store = await readStore(paths.publicationsStoragePath); const now = (options.now || (() => new Date().toISOString()))();
    const handoffToken = (options.tokenFactory || (() => randomBytes(32).toString("base64url")))();
    if (!handoffToken.trim()) throw new PosePublicationValidationError("发布令牌无效");
    const existingIndex = store.publications.findIndex((item) => item.platform === platform && item.poseId === prepared.pose.id && item.contentHash === prepared.contentHash);
    if (existingIndex >= 0) { const current = store.publications[existingIndex]; const next = { ...current, state: "prepared" as const, error: "", updatedAt: now, handoffTokenHash: tokenHash(handoffToken), handoffExpiresAt: new Date(new Date(now).getTime() + TTL).toISOString() }; const publications = [...store.publications]; publications[existingIndex] = next; await writeStore(paths.publicationsStoragePath, { publications }); return { publication: publicPublication(next), handoffToken }; }
    const id = requiredId((options.idFactory || randomUUID)(), "发布任务编号"); if (store.publications.some((item) => item.id === id)) throw new PosePublicationValidationError("发布任务编号重复");
    const directory = join(paths.mediaRoot, "generated", "pose-publications", id);
    try {
      for (let index = 0; index < prepared.files.length; index++) { const file = prepared.files[index]; const destination = imagePath(id, prepared.payload.images[index].fileName, paths.mediaRoot); await mkdir(dirname(destination), { recursive: true }); await copyFile(file.filePath, destination); }
      const publication: StoredPosePublication = { id, poseId: prepared.pose.id, platform, sourceUpdatedAt: prepared.pose.updatedAt, contentHash: prepared.contentHash, mode: "image", payload: prepared.payload, state: "prepared", error: "", createdAt: now, updatedAt: now, handoffTokenHash: tokenHash(handoffToken), handoffExpiresAt: new Date(new Date(now).getTime() + TTL).toISOString() };
      await writeStore(paths.publicationsStoragePath, { publications: [...store.publications, publication] }); return { publication: publicPublication(publication), handoffToken };
    } catch (error) { await rm(directory, { recursive: true, force: true }); throw error; }
  });
}

export function prepareXiaohongshuPosePublication(poseId: string, variantIds: string[], options: PosePublicationOptions = {}) { return prepare("xiaohongshu", poseId, variantIds, options); }
export function prepareDouyinPosePublication(poseId: string, variantIds: string[], options: PosePublicationOptions = {}) { return prepare("douyin", poseId, variantIds, options); }
export async function getPosePublication(id: string, storagePath = defaults().publicationsStoragePath) { const publication = (await readStore(storagePath)).publications.find((item) => item.id === requiredId(id, "发布任务编号")); return publication ? publicPublication(publication) : undefined; }
export async function authorizePosePublication(id: string, token: string, options: PosePublicationOptions = {}) { const paths = defaults(options); const publication = (await readStore(paths.publicationsStoragePath)).publications.find((item) => item.id === requiredId(id, "发布任务编号")); if (!publication || !token) throw new PosePublicationAuthorizationError("发布任务授权无效"); const expected = Buffer.from(publication.handoffTokenHash, "hex"); const received = Buffer.from(tokenHash(token), "hex"); const now = new Date((options.now || (() => new Date().toISOString()))()).getTime(); if (expected.length !== received.length || !timingSafeEqual(expected, received) || now > new Date(publication.handoffExpiresAt).getTime()) throw new PosePublicationAuthorizationError("发布任务授权已失效，请回到映造重新发起"); return publicPublication(publication); }
export async function updatePosePublicationState(id: string, state: PosePublicationState, error = "", options: PosePublicationOptions = {}) { const paths = defaults(options); return lock(paths.publicationsStoragePath, async () => { const store = await readStore(paths.publicationsStoragePath); const index = store.publications.findIndex((item) => item.id === requiredId(id, "发布任务编号")); if (index < 0) return undefined; const current = store.publications[index]; if (!states[current.state].includes(state)) throw new PosePublicationValidationError(`发布任务不能从 ${current.state} 更新为 ${state}`); const next = { ...current, state, error: state === "failed" ? String(error || "自动填充失败") : "", updatedAt: (options.now || (() => new Date().toISOString()))() }; const publications = [...store.publications]; publications[index] = next; await writeStore(paths.publicationsStoragePath, { publications }); return publicPublication(next); }); }
export async function getAuthorizedPosePublicationImage(publicationId: string, imageId: string, token: string, options: PosePublicationOptions = {}) { const publication = await authorizePosePublication(publicationId, token, options); const image = publication.payload.images.find((item) => item.id === requiredId(imageId, "发布图片编号")); return image ? { publication, image, filePath: imagePath(publication.id, image.fileName, defaults(options).mediaRoot) } : undefined; }

export async function cleanupExpiredPosePublications(options: PosePublicationOptions = {}) {
  const paths = defaults(options);
  return lock(paths.publicationsStoragePath, async () => {
    const store = await readStore(paths.publicationsStoragePath);
    const now = new Date((options.now || (() => new Date().toISOString()))()).getTime();
    if (!Number.isFinite(now)) throw new PosePublicationValidationError("清理时间无效");
    const cutoff = now - RETENTION;
    const expired = store.publications.filter((publication) => {
      const updatedAt = new Date(publication.updatedAt).getTime();
      return Number.isFinite(updatedAt) && updatedAt < cutoff;
    });
    if (!expired.length) return { removed: 0 };

    const expiredIds = new Set(expired.map((publication) => publication.id));
    await Promise.all(expired.map((publication) => rm(
      join(paths.mediaRoot, "generated", "pose-publications", requiredId(publication.id, "发布任务编号")),
      { recursive: true, force: true },
    )));
    await writeStore(paths.publicationsStoragePath, {
      publications: store.publications.filter((publication) => !expiredIds.has(publication.id)),
    });
    return { removed: expired.length };
  });
}
