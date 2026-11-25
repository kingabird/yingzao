import { randomUUID } from "node:crypto";
import { canonicalReferenceCategory } from "./digital-asset-schema";
import { paths, repository } from "./digital-asset-repository";
import { DigitalAssetValidationError, requiredText, optionalText, textArray } from "./digital-asset-validation";
import type { DigitalAsset, DigitalAssetOutfitGroup, DigitalAssetOutfitGroupInput, DigitalAssetStore, DigitalAssetWriteOptions } from "./digital-asset-types";

export function validateReferenceSource(store: DigitalAssetStore, owner: DigitalAsset, role: string, sourceAssetId: string) {
  if (!sourceAssetId) return undefined;
  if (owner.kind !== "character" || role !== "outfit") throw new DigitalAssetValidationError("只有人物固定穿搭可以关联来源服饰");
  const source = store.assets.find((asset) => asset.id === sourceAssetId);
  if (!source || source.kind !== "outfit" || source.status !== "active") throw new DigitalAssetValidationError("来源必须是使用中的服饰资产");
  return source.id;
}

export function requireOutfitOwner(store: DigitalAssetStore, id: string) {
  const owner = store.assets.find((asset) => asset.id === requiredText(id, "资产编号"));
  if (!owner) throw new DigitalAssetValidationError("数字资产不存在");
  if (owner.kind !== "character") throw new DigitalAssetValidationError("只有人物资产可以管理穿搭套组");
  if (owner.status !== "active") throw new DigitalAssetValidationError("已归档人物不能修改穿搭套组");
  return owner;
}

export function requireOutfitGroup(owner: DigitalAsset, groupId: string) {
  const group = owner.outfitGroups?.find((item) => item.id === groupId);
  if (!group) throw new DigitalAssetValidationError("未找到当前人物的穿搭套组");
  return group;
}

function validateOutfitReferenceIds(owner: DigitalAsset, value: unknown) {
  const ids = textArray(value, "参考图编号");
  for (const id of ids) {
    const reference = owner.references.find((item) => item.id === id);
    if (!reference || canonicalReferenceCategory(owner.kind, reference.role) !== "outfit") throw new DigitalAssetValidationError("只能选择当前人物的固定穿搭参考图");
  }
  return new Set(ids);
}

export function repairOutfitCovers(asset: DigitalAsset): DigitalAsset {
  if (!asset.outfitGroups) return asset;
  return { ...asset, outfitGroups: asset.outfitGroups.map((group) => {
    const references = asset.references.filter((reference) => reference.outfitGroupId === group.id && canonicalReferenceCategory(asset.kind, reference.role) === "outfit");
    if (references.some((reference) => reference.id === group.coverReferenceId)) return group;
    const rest = { ...group };
    delete rest.coverReferenceId;
    return { ...rest, ...(references[0] ? { coverReferenceId: references[0].id } : {}) };
  }) };
}

function moveOutfitReferences(owner: DigitalAsset, ids: Set<string>, groupId: string | null) {
  return owner.references.map((reference) => {
    if (!ids.has(reference.id)) return reference;
    const rest = { ...reference };
    delete rest.outfitGroupId;
    return { ...rest, ...(groupId ? { outfitGroupId: groupId } : {}) };
  });
}

async function writeOutfitChange(store: DigitalAssetStore, owner: DigitalAsset, next: DigitalAsset, options: DigitalAssetWriteOptions, commit: (value: DigitalAssetStore) => Promise<void>) {
  const repaired = repairOutfitCovers(next);
  if (JSON.stringify(repaired) === JSON.stringify(owner)) return owner;
  const updated = { ...repaired, revision: owner.revision + 1, updatedAt: (options.now || (() => new Date().toISOString()))() };
  await commit({ assets: store.assets.map((asset) => asset.id === owner.id ? updated : asset) });
  return updated;
}

export async function saveDigitalAssetOutfitGroup(id: string, input: DigitalAssetOutfitGroupInput, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const owner = requireOutfitOwner(store, id);
    const groupId = optionalText(input.groupId, "穿搭套组编号");
    const current = groupId ? requireOutfitGroup(owner, groupId) : undefined;
    const name = requiredText(input.name, "穿搭名称");
    if (name.length > 80) throw new DigitalAssetValidationError("穿搭名称不能超过 80 字");
    if (owner.outfitGroups?.some((group) => group.id !== groupId && group.name === name)) throw new DigitalAssetValidationError("已有同名穿搭，请选择该套组或使用其他名称");
    const ids = validateOutfitReferenceIds(owner, input.referenceIds);
    const sourceAssetId = input.sourceAssetId === undefined ? current?.sourceAssetId : optionalText(input.sourceAssetId, "来源服饰编号");
    if (sourceAssetId && sourceAssetId !== current?.sourceAssetId) validateReferenceSource(store, owner, "outfit", sourceAssetId);
    const nextId = current?.id || randomUUID();
    const references = moveOutfitReferences(owner, ids, nextId);
    const coverReferenceId = input.coverReferenceId === undefined ? current?.coverReferenceId : optionalText(input.coverReferenceId, "封面参考图编号");
    if (coverReferenceId && !references.some((reference) => reference.id === coverReferenceId && reference.outfitGroupId === nextId)) throw new DigitalAssetValidationError("封面必须属于当前穿搭套组");
    const group: DigitalAssetOutfitGroup = { id: nextId, name, ...(sourceAssetId ? { sourceAssetId } : {}), ...(coverReferenceId ? { coverReferenceId } : {}) };
    const outfitGroups = current ? owner.outfitGroups!.map((item) => item.id === current.id ? group : item) : [...(owner.outfitGroups || []), group];
    return writeOutfitChange(store, owner, { ...owner, references, outfitGroups }, options, commit);
  });
}

export async function assignDigitalAssetOutfitGroup(id: string, referenceIds: string[], groupId: string | null, options: DigitalAssetWriteOptions = {}) {
  const { storagePath } = paths(options);
  return repository(storagePath).transaction(async (store, commit) => {
    const owner = requireOutfitOwner(store, id);
    const targetId = optionalText(groupId, "穿搭套组编号") || null;
    if (targetId) requireOutfitGroup(owner, targetId);
    const ids = validateOutfitReferenceIds(owner, referenceIds);
    if (!ids.size) throw new DigitalAssetValidationError("请先选择固定穿搭参考图");
    return writeOutfitChange(store, owner, { ...owner, references: moveOutfitReferences(owner, ids, targetId) }, options, commit);
  });
}
