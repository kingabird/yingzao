import { randomUUID } from "node:crypto";
import { createJsonRepository } from "./json-repository";
import { assertAssetRevision } from "./asset-revision";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";
import { POSE_REVIEW_NOTE_LIMIT, POSE_REVIEW_STATUSES, readPoseReview, samePoseReview, type PoseReviewInput, type PoseVariantReview } from "./pose-review";

export const POSE_VARIANT_ROLES = ["original", "neutral", "openpose", "contact-depth", "fused", "reference-generated"] as const;
export type PoseVariantRole = typeof POSE_VARIANT_ROLES[number];
export type PoseAssetStatus = "active" | "archived";
export type PoseVariant = { id: string; role: PoseVariantRole; label: string; fileName: string; mimeType: string; byteSize: number; createdAt: string; review?: PoseVariantReview };
export type PoseAsset = { id: string; slug: string; href: string; name: string; summary: string; tags: string[]; status: PoseAssetStatus; revision: number; primaryVariantId?: string; variants: PoseVariant[]; createdAt: string; updatedAt: string };
export type PoseAssetInput = { name: string; summary?: string; tags?: string[] };
export type PoseAssetUpdate = Partial<PoseAssetInput> & { archived?: boolean; primaryVariantId?: string | null };
export type PoseVariantInput = { name: string; type: string; bytes: Uint8Array; label: string; role: PoseVariantRole };
export type PoseAssetWriteOptions = { expectedRevision?: unknown; storagePath?: string; mediaRoot?: string; idFactory?: () => string; variantIdFactory?: () => string; now?: () => string };
type PoseStore = { poses: PoseAsset[] };

export class PoseAssetValidationError extends Error {}
export const MAX_POSE_IMAGE_BYTES = 20 * 1024 * 1024;
const imageTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" } as const;

function defaults(options: PoseAssetWriteOptions = {}) { return { storagePath: options.storagePath || process.env.YINGZAO_POSE_ASSETS_PATH || join(process.cwd(), "data", "pose-assets.json"), mediaRoot: options.mediaRoot || mediaRootPath() }; }
function required(value: unknown, field: string) { if (typeof value !== "string" || !value.trim()) throw new PoseAssetValidationError(`${field}不能为空`); return value.trim(); }
function optional(value: unknown, field: string) { if (value == null) return ""; if (typeof value !== "string") throw new PoseAssetValidationError(`${field}必须是文本`); return value.trim(); }
function tags(value: unknown) { if (value == null) return []; if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw new PoseAssetValidationError("动作标签必须是文本列表"); return [...new Set(value.map((v) => v.trim()).filter(Boolean))]; }
function repository(storagePath: string) {
  return createJsonRepository<PoseStore>({
    storagePath, schemaVersion: 1, defaultValue: () => ({ poses: [] }),
    migrations: { 0: (value) => value },
    validate(value) {
      const store = value as PoseStore;
      if (!store || !Array.isArray(store.poses) || store.poses.some((pose) => !pose || typeof pose.id !== "string"
        || typeof pose.name !== "string" || !Array.isArray(pose.variants) || !Number.isSafeInteger(pose.revision) || pose.revision < 1)) {
        throw new PoseAssetValidationError("动作资料库格式无效");
      }
      if (store.poses.some((pose) => pose.variants.some((variant) => variant.review !== undefined && (!variant.review
        || !POSE_REVIEW_STATUSES.includes(variant.review.status) || typeof variant.review.note !== "string"
        || variant.review.note.length > POSE_REVIEW_NOTE_LIMIT || typeof variant.review.updatedAt !== "string")))) {
        throw new PoseAssetValidationError("动作审片记录格式无效");
      }
      return { poses: store.poses };
    },
  });
}
function readStore(path: string) { return repository(path).read(); }
function slugFor(name: string, id: string) { const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); return slug || `pose-${id.slice(0, 12)}`; }
function uniqueSlug(base: string, poses: PoseAsset[]) { if (!poses.some((p) => p.slug === base)) return base; let n = 2; while (poses.some((p) => p.slug === `${base}-${n}`)) n++; return `${base}-${n}`; }
function normalizeInput(input: PoseAssetInput) { return { name: required(input?.name, "动作名称"), summary: optional(input?.summary, "动作简介"), tags: tags(input?.tags) }; }

export async function listPoseAssets(path = defaults().storagePath) { return (await readStore(path)).poses.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
export async function getPoseAssetById(id: string, path = defaults().storagePath) { return (await readStore(path)).poses.find((pose) => pose.id === id); }
export async function getPoseAssetBySlug(slug: string, path = defaults().storagePath) { return (await readStore(path)).poses.find((pose) => pose.slug === slug); }

export async function createPoseAsset(input: PoseAssetInput, options: PoseAssetWriteOptions = {}) {
  const { storagePath } = defaults(options);
  return repository(storagePath).transaction(async (store, commit) => { const normalized = normalizeInput(input); const id = (options.idFactory || randomUUID)(); const now = (options.now || (() => new Date().toISOString()))(); const slug = uniqueSlug(slugFor(normalized.name, id), store.poses); const pose: PoseAsset = { id, slug, href: `/poses/${slug}`, ...normalized, status: "active", revision: 1, variants: [], createdAt: now, updatedAt: now }; await commit({ poses: [...store.poses, pose] }); return pose; });
}

export async function updatePoseAsset(id: string, changes: PoseAssetUpdate, options: PoseAssetWriteOptions = {}) {
  const { storagePath } = defaults(options);
  return repository(storagePath).transaction(async (store, commit) => { const index = store.poses.findIndex((p) => p.id === id); if (index < 0) return undefined; const current = store.poses[index]; assertAssetRevision(current.revision, options.expectedRevision); const primary = changes.primaryVariantId === null ? undefined : changes.primaryVariantId ?? current.primaryVariantId; if (primary && !current.variants.some((v) => v.id === primary)) throw new PoseAssetValidationError("主要参考不属于当前动作"); const updated: PoseAsset = { ...current, ...(changes.name !== undefined ? { name: required(changes.name, "动作名称") } : {}), ...(changes.summary !== undefined ? { summary: optional(changes.summary, "动作简介") } : {}), ...(changes.tags !== undefined ? { tags: tags(changes.tags) } : {}), status: changes.archived === undefined ? current.status : changes.archived ? "archived" : "active", primaryVariantId: primary, revision: current.revision + 1, updatedAt: (options.now || (() => new Date().toISOString()))() }; const poses = [...store.poses]; poses[index] = updated; await commit({ poses }); return updated; });
}

export async function updatePoseVariantReview(id: string, variantId: string, input: PoseReviewInput, options: PoseAssetWriteOptions = {}) {
  if (!input || !POSE_REVIEW_STATUSES.includes(input.status)) throw new PoseAssetValidationError("审片状态无效");
  if (typeof input.note !== "string" || input.note.length > POSE_REVIEW_NOTE_LIMIT) throw new PoseAssetValidationError(`审片备注必须是 ${POSE_REVIEW_NOTE_LIMIT} 字以内的文本`);
  if (options.expectedRevision === undefined) throw new PoseAssetValidationError("保存审片记录需要资料修订号");
  const review = { status: input.status, note: input.note.trim() };
  return repository(defaults(options).storagePath).transaction(async (store, commit) => {
    const index = store.poses.findIndex((pose) => pose.id === id);
    if (index < 0) return undefined;
    const current = store.poses[index];
    const variant = current.variants.find((item) => item.id === variantId);
    if (!variant) return undefined;
    assertAssetRevision(current.revision, options.expectedRevision);
    if (current.status === "archived") throw new PoseAssetValidationError("已归档动作仅可查看审片记录");
    if (samePoseReview(readPoseReview(variant), review)) return current;
    const now = (options.now || (() => new Date().toISOString()))();
    const updated: PoseAsset = {
      ...current, revision: current.revision + 1, updatedAt: now,
      variants: current.variants.map((item) => item.id === variantId ? { ...item, review: { ...review, updatedAt: now } } : item),
    };
    const poses = [...store.poses];
    poses[index] = updated;
    await commit({ poses });
    return updated;
  });
}

function variantPath(poseId: string, fileName: string, root: string) { if (basename(fileName) !== fileName) throw new PoseAssetValidationError("动作图片文件名无效"); return resolveMediaStorageKey(createMediaStorageKey("pose-assets", poseId, fileName), root); }
export async function addPoseVariant(id: string, input: PoseVariantInput, options: PoseAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = defaults(options); const extension = imageTypes[input.type as keyof typeof imageTypes];
  if (!extension) throw new PoseAssetValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片"); if (!input.bytes.byteLength) throw new PoseAssetValidationError("动作图片不能为空"); if (input.bytes.byteLength > MAX_POSE_IMAGE_BYTES) throw new PoseAssetValidationError("动作图片不能超过 20 MB"); if (!POSE_VARIANT_ROLES.includes(input.role)) throw new PoseAssetValidationError("动作版本类型无效");
  return repository(storagePath).transaction(async (store, commit) => { const index = store.poses.findIndex((p) => p.id === id); if (index < 0) throw new PoseAssetValidationError("动作不存在"); if (store.poses[index].status === "archived") throw new PoseAssetValidationError("已归档动作不能添加视觉版本"); const variantId = (options.variantIdFactory || randomUUID)(); const fileName = `${variantId}.${extension}`; const filePath = variantPath(id, fileName, mediaRoot); const pending = `${filePath}.${randomUUID()}.pending`; const now = (options.now || (() => new Date().toISOString()))(); const variant: PoseVariant = { id: variantId, role: input.role, label: required(input.label, "版本名称"), fileName, mimeType: input.type, byteSize: input.bytes.byteLength, createdAt: now }; await mkdir(dirname(filePath), { recursive: true }); await writeFile(pending, input.bytes); await rename(pending, filePath); try { const current = store.poses[index]; const updated = { ...current, variants: [...current.variants, variant], primaryVariantId: current.primaryVariantId || variant.id, revision: current.revision + 1, updatedAt: now }; const poses = [...store.poses]; poses[index] = updated; await commit({ poses }); return variant; } catch (error) { await rm(filePath, { force: true }); throw error; } });
}

export async function removePoseVariant(id: string, variantId: string, options: PoseAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = defaults(options); return repository(storagePath).transaction(async (store, commit) => { const index = store.poses.findIndex((p) => p.id === id); if (index < 0) return undefined; const current = store.poses[index]; const variant = current.variants.find((v) => v.id === variantId); if (!variant) return undefined; const path = variantPath(id, variant.fileName, mediaRoot); const staged = `${path}.${randomUUID()}.deleting`; let moved = false; try { await rename(path, staged); moved = true; } catch (error) { if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error; } const updated: PoseAsset = { ...current, variants: current.variants.filter((v) => v.id !== variantId), primaryVariantId: current.primaryVariantId === variantId ? undefined : current.primaryVariantId, revision: current.revision + 1, updatedAt: (options.now || (() => new Date().toISOString()))() }; const poses = [...store.poses]; poses[index] = updated; try { await commit({ poses }); } catch (error) { if (moved) await rename(staged, path).catch(() => undefined); throw error; } if (moved) await rm(staged, { force: true }); return updated; });
}

export async function getPoseVariantFile(id: string, variantId: string, options: PoseAssetWriteOptions = {}) { const { storagePath, mediaRoot } = defaults(options); const pose = await getPoseAssetById(id, storagePath); const variant = pose?.variants.find((v) => v.id === variantId); return pose && variant ? { pose, variant, filePath: variantPath(id, variant.fileName, mediaRoot) } : undefined; }
