import { access } from "node:fs/promises";
import { readPromptLibrary } from "./prompts";
import { withVideoProjectLinkTarget } from "./video-project-repository";
import { DIGITAL_ASSET_KIND_LABELS, DIGITAL_ASSET_PROFILE_FIELDS, referenceCategoryLabel } from "./digital-asset-schema";
import { paths, repository, readStore } from "./digital-asset-repository";
import { digitalAssetReferencePath } from "./digital-asset-references";
import { DigitalAssetValidationError, requiredText, optionalText, textArray } from "./digital-asset-validation";
import type { DigitalAsset, DigitalAssetContext, DigitalAssetContextSnapshot, DigitalAssetLink, DigitalAssetLinkInput, DigitalAssetTargetType, DigitalAssetWriteOptions } from "./digital-asset-types";

async function validateLinkTarget(input: DigitalAssetLinkInput, options: DigitalAssetWriteOptions) {
  if (input.targetType === "prompt") {
    const prompts = await readPromptLibrary(options.promptStoragePath);
    if (!prompts.prompts.some((prompt) => prompt.id === input.targetId)) throw new DigitalAssetValidationError("关联的提示词不存在");
    return;
  }
  throw new DigitalAssetValidationError("此关联类型需要私有集成支持");
}

export async function upsertDigitalAssetLink(id: string, input: DigitalAssetLinkInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  const normalized: DigitalAssetLinkInput = {
    targetType: input.targetType,
    targetId: requiredText(input.targetId, "关联目标"),
    role: optionalText(input.role, "关联用途"),
    note: optionalText(input.note, "关联说明"),
    referenceIds: textArray(input.referenceIds, "关联参考图"),
  };
  if (normalized.targetType !== "prompt" && normalized.targetType !== "project" && normalized.targetType !== "video-project") throw new DigitalAssetValidationError("关联类型无效");
  const saveLink = () => repository(storagePath).transaction(async (store, commit) => {
    const index = store.assets.findIndex((asset) => asset.id === id);
    if (index < 0) throw new DigitalAssetValidationError("数字资产不存在");
    if (store.assets[index].status === "archived") throw new DigitalAssetValidationError("已归档资产不能新增关联");
    const availableReferenceIds = new Set(store.assets[index].references.map((reference) => reference.id));
    const missingReferenceId = normalized.referenceIds?.find((referenceId) => !availableReferenceIds.has(referenceId));
    if (missingReferenceId) throw new DigitalAssetValidationError("选择的参考图不属于这个数字资产");
    const field = normalized.targetType === "prompt" ? "promptLinks" : normalized.targetType === "video-project" ? "videoProjectLinks" : "projectLinks";
    const timestamp = (options.now || (() => new Date().toISOString()))();
    const links = store.assets[index][field].filter((link) => link.targetId !== normalized.targetId);
    links.push({ targetId: normalized.targetId, role: normalized.role, note: normalized.note, referenceIds: normalized.referenceIds || [], createdAt: timestamp });
    const updated = { ...store.assets[index], revision: store.assets[index].revision + 1, [field]: links, updatedAt: timestamp };
    const assets = [...store.assets];
    assets[index] = updated;
    await commit({ assets });
    return updated;
  });
  if (normalized.targetType === "video-project") {
    const updated = await withVideoProjectLinkTarget(normalized.targetId, saveLink, options.videoProjectStoragePath);
    if (!updated) throw new DigitalAssetValidationError("关联的视频项目不存在");
    return updated;
  }
  await validateLinkTarget(normalized, options);
  return saveLink();
}

export async function removeDigitalAssetLink(id: string, input: Pick<DigitalAssetLinkInput, "targetType" | "targetId">, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const index = store.assets.findIndex((asset) => asset.id === id);
    if (index < 0) return undefined;
    const field = input.targetType === "prompt" ? "promptLinks" : input.targetType === "video-project" ? "videoProjectLinks" : "projectLinks";
    const links = store.assets[index][field].filter((link) => link.targetId !== input.targetId);
    const updated = { ...store.assets[index], revision: store.assets[index].revision + 1, [field]: links, updatedAt: (options.now || (() => new Date().toISOString()))() };
    const assets = [...store.assets];
    assets[index] = updated;
    await commit({ assets });
    return updated;
  });
}

export async function removePromptLinksFromDigitalAssets(promptId: string, options: DigitalAssetWriteOptions = {}) {
  const normalizedPromptId = requiredText(promptId, "提示词编号");
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const timestamp = (options.now || (() => new Date().toISOString()))();
    let count = 0;
    const assets = store.assets.map((asset) => {
      const promptLinks = asset.promptLinks.filter((link) => link.targetId !== normalizedPromptId);
      if (promptLinks.length === asset.promptLinks.length) return asset;
      count += 1;
      return { ...asset, promptLinks, revision: asset.revision + 1, updatedAt: timestamp };
    });
    if (count) await commit({ assets });
    return count;
  });
}

export async function removeVideoProjectLinksFromDigitalAssets(projectId: string, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  await repository(storagePath).transaction(async (store, commit) => {
    let changed = false;
    const assets = store.assets.map((asset) => {
      const videoProjectLinks = asset.videoProjectLinks.filter((link) => link.targetId !== projectId);
      if (videoProjectLinks.length === asset.videoProjectLinks.length) return asset;
      changed = true;
      return { ...asset, videoProjectLinks, revision: asset.revision + 1 };
    });
    if (changed) await commit({ assets });
  });
}

export async function buildDigitalAssetContext(target: { targetType: DigitalAssetTargetType; targetId: string }, options: DigitalAssetWriteOptions = {}): Promise<DigitalAssetContext> {
  const { storagePath, mediaRoot } = paths(options);
  const field = target.targetType === "prompt" ? "promptLinks" : target.targetType === "video-project" ? "videoProjectLinks" : "projectLinks";
  const matched = (await readStore(storagePath)).assets
    .map((asset) => ({ asset, link: asset[field].find((item) => item.targetId === target.targetId) }))
    .filter((item): item is { asset: DigitalAsset; link: DigitalAssetLink } => Boolean(item.link))
    .sort((a, b) => a.asset.name.localeCompare(b.asset.name, "zh-CN") || a.asset.id.localeCompare(b.asset.id));

  const blocks: string[] = [];
  const snapshots: DigitalAssetContextSnapshot[] = [];
  for (const { asset, link } of matched) {
    if (asset.status === "archived") throw new DigitalAssetValidationError(`${asset.name} 已归档，不能用于新的生成上下文`);
    const selectedReferenceIds = new Set(link.referenceIds || []);
    const selectedReferences = asset.references.filter((reference) => selectedReferenceIds.has(reference.id));
    for (const reference of selectedReferences) {
      try {
        await access(digitalAssetReferencePath(asset.id, reference, mediaRoot));
      } catch {
        throw new DigitalAssetValidationError(`${asset.name} 的参考图“${reference.label}”文件缺失`);
      }
    }
    const lines = [`数字资产：${asset.name}（${DIGITAL_ASSET_KIND_LABELS[asset.kind]}）`];
    if (asset.summary) lines.push(`简介：${asset.summary}`);
    if (asset.aliases.length) lines.push(`别名：${asset.aliases.join("、")}`);
    if (asset.tags.length) lines.push(`标签：${asset.tags.join("、")}`);
    if (link.role) lines.push(`用途：${link.role}`);
    if (link.note) lines.push(`本次说明：${link.note}`);
    for (const fieldDefinition of DIGITAL_ASSET_PROFILE_FIELDS[asset.kind]) {
      if (asset.profile[fieldDefinition.key]) lines.push(`${fieldDefinition.label}：${asset.profile[fieldDefinition.key]}`);
    }
    if (selectedReferences.length) lines.push(`参考图：${selectedReferences.map((reference) => `${reference.label}（${referenceCategoryLabel(asset.kind, reference.role)}，/api/digital-assets/${asset.id}/references/${reference.id}/file）`).join("；")}`);
    blocks.push(lines.join("\n"));
    snapshots.push({ assetId: asset.id, revision: asset.revision, name: asset.name, kind: asset.kind, profile: { ...asset.profile }, referenceIds: selectedReferences.map((reference) => reference.id), role: link.role, note: link.note });
  }
  return { text: blocks.join("\n\n"), snapshots };
}
