import { randomUUID } from "node:crypto";
import { assertAssetRevision } from "./asset-revision";
import { defaultStoragePath, paths, repository, readStore } from "./digital-asset-repository";
import { requiredText, normalizeInput, makeSlug, uniqueSlug } from "./digital-asset-validation";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetStatus, DigitalAssetWriteOptions } from "./digital-asset-types";

// Stable public entry point; domain operations share one repository and transaction boundary.
export { DIGITAL_ASSET_KIND_LABELS, DIGITAL_ASSET_PROFILE_FIELDS } from "./digital-asset-schema";
export type { DigitalAssetKind } from "./digital-asset-schema";
export type * from "./digital-asset-types";
export { DigitalAssetValidationError, MAX_DIGITAL_ASSET_IMAGE_BYTES } from "./digital-asset-validation";
export { saveDigitalAssetOutfitGroup, assignDigitalAssetOutfitGroup } from "./digital-asset-outfit-service";
export { createDigitalAssetWithReference, addDigitalAssetReference, updateDigitalAssetReference, removeDigitalAssetReference, digitalAssetReferencePath, getDigitalAssetReferenceFile } from "./digital-asset-references";
export { upsertDigitalAssetLink, removeDigitalAssetLink, removePromptLinksFromDigitalAssets, buildDigitalAssetContext } from "./digital-asset-links";

export async function listDigitalAssets(storagePath = defaultStoragePath()) {
  return (await readStore(storagePath)).assets.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name, "zh-CN"));
}

export async function getDigitalAssetById(id: string, storagePath = defaultStoragePath()) {
  return (await readStore(storagePath)).assets.find((asset) => asset.id === id);
}

export async function getDigitalAssetBySlug(slug: string, storagePath = defaultStoragePath()) {
  return (await readStore(storagePath)).assets.find((asset) => asset.slug === slug);
}

export async function createDigitalAsset(input: DigitalAssetInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const normalized = normalizeInput(input);
    const id = (options.idFactory || randomUUID)();
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const slug = uniqueSlug(makeSlug(normalized.name, id), store.assets);
    const asset: DigitalAsset = {
      id,
      slug,
      href: `/digital-assets/${slug}`,
      ...normalized,
      status: "active",
      references: [],
      projectLinks: [],
      videoProjectLinks: [],
      promptLinks: [],
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await commit({ assets: [...store.assets, asset] });
    return asset;
  });
}

export async function updateDigitalAsset(id: string, input: DigitalAssetInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const normalizedId = requiredText(id, "资产编号");
    const normalized = normalizeInput(input);
    const index = store.assets.findIndex((asset) => asset.id === normalizedId);
    if (index < 0) return undefined;
    const existing = store.assets[index];
    assertAssetRevision(existing.revision, options.expectedRevision);
    const updated: DigitalAsset = {
      ...existing,
      ...normalized,
      source: existing.source,
      revision: existing.revision + 1,
      updatedAt: (options.now || (() => new Date().toISOString()))(),
    };
    const assets = [...store.assets];
    assets[index] = updated;
    await commit({ assets });
    return updated;
  });
}

export async function archiveDigitalAsset(id: string, archived: boolean, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const index = store.assets.findIndex((asset) => asset.id === id);
    if (index < 0) return undefined;
    const status: DigitalAssetStatus = archived ? "archived" : "active";
    const existing = store.assets[index];
    assertAssetRevision(existing.revision, options.expectedRevision);
    if (existing.status === status) return existing;
    const updated = { ...existing, status, revision: existing.revision + 1, updatedAt: (options.now || (() => new Date().toISOString()))() };
    const assets = [...store.assets];
    assets[index] = updated;
    await commit({ assets });
    return updated;
  });
}
