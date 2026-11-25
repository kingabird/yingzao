import { canonicalReferenceCategory } from "./digital-asset-schema";
import type { DigitalAsset, DigitalAssetOutfitGroup, DigitalAssetReference } from "./digital-assets";

export const UNGROUPED_OUTFIT_ID = "ungrouped";

export function fixedOutfitReferences(asset: DigitalAsset) {
  return asset.kind === "character" ? asset.references.filter((reference) => canonicalReferenceCategory(asset.kind, reference.role) === "outfit") : [];
}

export function outfitGroupReferences(asset: DigitalAsset, groupId: string) {
  return fixedOutfitReferences(asset).filter((reference) => groupId === UNGROUPED_OUTFIT_ID ? !reference.outfitGroupId : reference.outfitGroupId === groupId);
}

export function outfitGroupCover(group: DigitalAssetOutfitGroup, references: DigitalAssetReference[]) {
  return references.find((reference) => reference.id === group.coverReferenceId) || references[0];
}
