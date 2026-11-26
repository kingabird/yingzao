import { randomUUID } from "node:crypto";
import { lstat, mkdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { canonicalReferenceCategory } from "./digital-asset-schema";
import { createMediaStorageKey, mediaRootPath, resolveMediaStorageKey } from "./media-storage";
import { paths, repository, readStore } from "./digital-asset-repository";
import { DigitalAssetValidationError, requiredText, normalizeInput, validateReferenceInput, makeSlug, uniqueSlug } from "./digital-asset-validation";
import { validateReferenceSource, requireOutfitOwner, requireOutfitGroup, repairOutfitCovers } from "./digital-asset-outfit-service";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetLink, DigitalAssetReference, DigitalAssetReferenceInput, DigitalAssetReferenceMetadataInput, DigitalAssetWriteOptions } from "./digital-asset-types";

export async function createDigitalAssetWithReference(input: DigitalAssetInput, referenceInput: DigitalAssetReferenceInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  const normalized = normalizeInput(input);
  const normalizedReference = validateReferenceInput(referenceInput);
  return repository(storagePath).transaction(async (store, commit) => {
    const id = (options.idFactory || randomUUID)();
    const referenceId = (options.referenceIdFactory || randomUUID)();
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const slug = uniqueSlug(makeSlug(normalized.name, id), store.assets);
    const fileName = `${referenceId}.${normalizedReference.extension}`;
    const filePath = digitalAssetReferencePath(id, { fileName }, mediaRoot);
    const pendingPath = `${filePath}.${randomUUID()}.pending`;
    const reference: DigitalAssetReference = {
      id: referenceId,
      label: normalizedReference.label,
      role: canonicalReferenceCategory(normalized.kind, normalizedReference.role),
      fileName,
      mimeType: referenceInput.type,
      byteSize: referenceInput.bytes.byteLength,
      createdAt: timestamp,
    };
    const asset: DigitalAsset = {
      id,
      slug,
      href: `/digital-assets/${slug}`,
      ...normalized,
      status: "active",
      references: [reference],
      projectLinks: [],
      videoProjectLinks: [],
      promptLinks: [],
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(pendingPath, referenceInput.bytes);
    await rename(pendingPath, filePath);
    try {
      await commit({ assets: [...store.assets, asset] });
      return asset;
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }
  });
}

export async function addDigitalAssetReference(id: string, input: DigitalAssetReferenceInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  const normalized = validateReferenceInput(input);
  return repository(storagePath).transaction(async (store, commit) => {
    const index = store.assets.findIndex((asset) => asset.id === id);
    if (index < 0) throw new DigitalAssetValidationError("数字资产不存在");
    const referenceId = (options.idFactory || randomUUID)();
    const fileName = `${referenceId}.${normalized.extension}`;
    const filePath = digitalAssetReferencePath(id, { fileName }, mediaRoot);
    const pendingPath = `${filePath}.${randomUUID()}.pending`;
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const owner = store.assets[index];
    const role = canonicalReferenceCategory(owner.kind, normalized.role);
    const sourceAssetId = validateReferenceSource(store, owner, role, normalized.sourceAssetId);
    if (normalized.outfitGroupId) {
      requireOutfitOwner(store, id);
      if (role !== "outfit") throw new DigitalAssetValidationError("只有固定穿搭参考图可以加入套组");
      requireOutfitGroup(owner, normalized.outfitGroupId);
    }
    const reference: DigitalAssetReference = { id: referenceId, label: normalized.label, role, fileName, mimeType: input.type, byteSize: input.bytes.byteLength, createdAt: timestamp, ...(sourceAssetId ? { sourceAssetId } : {}), ...(normalized.outfitGroupId ? { outfitGroupId: normalized.outfitGroupId } : {}) };
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(pendingPath, input.bytes);
    await rename(pendingPath, filePath);
    try {
      const existing = store.assets[index];
      const updated = repairOutfitCovers({ ...existing, references: [...existing.references, reference], revision: existing.revision + 1, updatedAt: timestamp });
      const assets = [...store.assets];
      assets[index] = updated;
      await commit({ assets });
      return reference;
    } catch (error) {
      await rm(filePath, { force: true });
      throw error;
    }
  });
}

export async function updateDigitalAssetReference(id: string, referenceId: string, input: DigitalAssetReferenceMetadataInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const index = store.assets.findIndex((asset) => asset.id === requiredText(id, "资产编号"));
    if (index < 0) return undefined;
    const asset = store.assets[index];
    const referenceIndex = asset.references.findIndex((reference) => reference.id === requiredText(referenceId, "参考图编号"));
    if (referenceIndex < 0) return undefined;
    const current = asset.references[referenceIndex];
    const role = canonicalReferenceCategory(asset.kind, requiredText(input.role, "参考图分类"));
    const label = input.label === undefined ? current.label : requiredText(input.label, "参考图名称");
    if (current.role === role && current.label === label) return asset;
    const references = [...asset.references];
    references[referenceIndex] = { ...current, label, role };
    if (role !== "outfit") delete references[referenceIndex].outfitGroupId;
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const updated = repairOutfitCovers({ ...asset, references, revision: asset.revision + 1, updatedAt: timestamp });
    const assets = [...store.assets];
    assets[index] = updated;
    await commit({ assets });
    return updated;
  });
}

export async function removeDigitalAssetReference(id: string, referenceId: string, options: DigitalAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const assetIndex = store.assets.findIndex((asset) => asset.id === requiredText(id, "资产编号"));
    if (assetIndex < 0) return undefined;
    const existing = store.assets[assetIndex];
    const normalizedReferenceId = requiredText(referenceId, "参考图编号");
    const reference = existing.references.find((item) => item.id === normalizedReferenceId);
    if (!reference) return undefined;

    const filePath = digitalAssetReferencePath(existing.id, reference, mediaRoot);
    const stagedPath = `${filePath}.${randomUUID()}.deleting`;
    let fileStaged = false;
    try {
      await rename(filePath, stagedPath);
      fileStaged = true;
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }

    const removeReferenceFromLinks = (links: DigitalAssetLink[]) => links.map((link) => ({
      ...link,
      referenceIds: link.referenceIds.filter((item) => item !== normalizedReferenceId),
    }));
    const updated: DigitalAsset = repairOutfitCovers({
      ...existing,
      references: existing.references.filter((item) => item.id !== normalizedReferenceId),
      projectLinks: removeReferenceFromLinks(existing.projectLinks),
      videoProjectLinks: removeReferenceFromLinks(existing.videoProjectLinks),
      promptLinks: removeReferenceFromLinks(existing.promptLinks),
      revision: existing.revision + 1,
      updatedAt: (options.now || (() => new Date().toISOString()))(),
    });
    const assets = [...store.assets];
    assets[assetIndex] = updated;
    try {
      await commit({ assets });
    } catch (error) {
      if (fileStaged) await rename(stagedPath, filePath).catch(() => undefined);
      throw error;
    }
    if (fileStaged) await rm(stagedPath, { force: true }).catch(() => undefined);
    return updated;
  });
}


function ignoreMissing(error: NodeJS.ErrnoException) {
  if (error.code !== "ENOENT") throw error;
}

export async function removeDigitalAssetMedia(asset: DigitalAsset, mediaRoot: string, commit: () => Promise<void>) {
  if (asset.id !== asset.id.trim()) throw new DigitalAssetValidationError("资产编号无效");
  const files = new Set(asset.references.map((reference) => digitalAssetReferencePath(asset.id, reference, mediaRoot)));
  const staged: Array<{ file: string; pending: string }> = [];

  try {
    for (const file of files) {
      const info = await lstat(file).catch(ignoreMissing);
      if (!info) continue;
      const parent = await realpath(dirname(file));
      if (parent !== join(await realpath(mediaRoot), "digital-assets", asset.id) || !info.isFile()) {
        throw new DigitalAssetValidationError("参考图路径不是资产库内的常规文件");
      }
      const pending = file + "." + randomUUID() + ".deleting";
      await rename(file, pending);
      staged.push({ file, pending });
    }
    await commit();
  } catch (error) {
    const restored = await Promise.allSettled(staged.map(({ file, pending }) => rename(pending, file)));
    const failures = restored.flatMap((result) => result.status === "rejected" ? [result.reason] : []);
    if (failures.length) throw new AggregateError([error, ...failures], "无法恢复已暂存的参考图");
    throw error;
  }

  const cleanup = await Promise.allSettled(staged.map(({ pending }) => rm(pending, { force: true })));
  const failures = cleanup.flatMap((result) => result.status === "rejected" ? [result.reason] : []);
  if (failures.length) console.error("数字资产已删除，部分暂存的参考图清理失败", ...failures);
  return failures.length > 0;
}

export function digitalAssetReferencePath(assetId: string, reference: Pick<DigitalAssetReference, "fileName">, mediaRoot = mediaRootPath()) {
  if (!reference.fileName || basename(reference.fileName) !== reference.fileName) throw new DigitalAssetValidationError("参考图文件名无效");
  return resolveMediaStorageKey(createMediaStorageKey("digital-assets", assetId, reference.fileName), mediaRoot);
}

export async function getDigitalAssetReferenceFile(assetId: string, referenceId: string, options: DigitalAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  const asset = (await readStore(storagePath)).assets.find(asset => asset.id === assetId);
  const reference = asset?.references.find((item) => item.id === referenceId);
  if (!asset || !reference) return undefined;
  return { asset, reference, filePath: digitalAssetReferencePath(asset.id, reference, mediaRoot) };
}
