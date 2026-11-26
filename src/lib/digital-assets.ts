import { randomUUID } from "node:crypto";
import { assertAssetRevision } from "./asset-revision";
import { defaultStoragePath, paths, repository, readStore } from "./digital-asset-repository";
import { requiredText, normalizeInput, makeSlug, uniqueSlug } from "./digital-asset-validation";
import { removeDigitalAssetMedia } from "./digital-asset-references";
import { readVideoProjects, withVideoProjectsLocked } from "./video-project-repository";
import type { VideoProject } from "./video-project-schema";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetStatus, DigitalAssetStore, DigitalAssetTargetType, DigitalAssetWriteOptions } from "./digital-asset-types";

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

export type DigitalAssetUsage =
  | { type: DigitalAssetTargetType; targetId: string }
  | { type: "outfit-group" | "outfit-reference"; targetId: string; slug: string; name: string; usageId: string; label: string }
  | { type: "video-frame"; targetId: string; slug: string; name: string; versionId: string; versionName: string; shotId: string; shotOrder: number; frameId: string; label: string; projectDeleting: boolean };

function collectDigitalAssetUsages(asset: DigitalAsset, store: DigitalAssetStore, projects: VideoProject[]): DigitalAssetUsage[] {
  const usages: DigitalAssetUsage[] = [
    ...asset.projectLinks.map(({ targetId }) => ({ type: "project" as const, targetId })),
    ...asset.videoProjectLinks.map(({ targetId }) => ({ type: "video-project" as const, targetId })),
    ...asset.promptLinks.map(({ targetId }) => ({ type: "prompt" as const, targetId })),
  ];
  for (const owner of store.assets) {
    if (owner.id === asset.id) continue;
    const target = { targetId: owner.id, name: owner.name, slug: owner.slug };
    for (const group of owner.outfitGroups ?? []) {
      if (group.sourceAssetId === asset.id) usages.push({ ...target, type: "outfit-group", usageId: group.id, label: group.name });
    }
    for (const reference of owner.references) {
      if (reference.sourceAssetId === asset.id) usages.push({ ...target, type: "outfit-reference", usageId: reference.id, label: reference.label });
    }
  }
  for (const project of projects) {
    for (const version of project.versions ?? []) {
      for (const shot of version.shots) {
        for (const frame of shot.frames) {
          if (frame.source.type !== "digital-asset-reference" || frame.source.parentId !== asset.id) continue;
          usages.push({
            type: "video-frame", targetId: project.id, slug: project.slug, name: project.title,
            versionId: version.id, versionName: version.name, shotId: shot.id, shotOrder: shot.order,
            frameId: frame.id, label: frame.label, projectDeleting: Boolean(project.deleting),
          });
        }
      }
    }
  }
  return usages;
}

export async function getDigitalAssetUsages(id: string, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  const store = await readStore(storagePath);
  const asset = store.assets.find((item) => item.id === id);
  if (!asset) return undefined;
  const projects = await readVideoProjects(options.videoProjectStoragePath, { includeDeleting: true });
  return collectDigitalAssetUsages(asset, store, projects);
}

export async function deleteDigitalAsset(id: string, options: DigitalAssetWriteOptions = {}) {
  const { storagePath, mediaRoot } = paths(options);
  // Video links and keyframes use the video-project lock before accessing the asset store.
  return withVideoProjectsLocked((projects) => repository(storagePath).transaction(async (store, commit) => {
    const asset = store.assets.find((item) => item.id === id);
    if (!asset) return undefined;

    const usages = collectDigitalAssetUsages(asset, store, projects);
    if (usages.length) return { deleted: false as const, usages };
    assertAssetRevision(asset.revision, options.expectedRevision ?? null);

    const assets = store.assets.filter((item) => item.id !== asset.id);
    const mediaCleanupPending = await removeDigitalAssetMedia(asset, mediaRoot, () => commit({ assets }));
    return { deleted: true as const, mediaCleanupPending };
  }), options.videoProjectStoragePath);
}
