import { DIGITAL_ASSET_PROFILE_FIELDS, type DigitalAssetKind } from "./digital-asset-schema";
import type { DigitalAsset, DigitalAssetReference, DigitalAssetStatus } from "./digital-assets";

export type DigitalAssetFilters = {
  query: string;
  kind: DigitalAssetKind | "all";
  status: DigitalAssetStatus | "all";
};

type FilterSearchInput = Record<string, string | string[] | undefined>;

const DIGITAL_ASSET_KINDS = new Set<DigitalAssetKind>(["character", "outfit", "product", "architecture"]);
const DIGITAL_ASSET_STATUSES = new Set<DigitalAssetStatus>(["active", "archived"]);

function firstSearchValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function filtersFromSearchParams(searchParams: FilterSearchInput): DigitalAssetFilters {
  const rawKind = firstSearchValue(searchParams.kind);
  const rawStatus = firstSearchValue(searchParams.status);
  return {
    query: firstSearchValue(searchParams.q)?.trim() || "",
    kind: rawKind && DIGITAL_ASSET_KINDS.has(rawKind as DigitalAssetKind) ? rawKind as DigitalAssetKind : "all",
    status: rawStatus === "all" || (rawStatus && DIGITAL_ASSET_STATUSES.has(rawStatus as DigitalAssetStatus)) ? rawStatus as DigitalAssetStatus | "all" : "active",
  };
}

export function filtersToSearchParams(filters: DigitalAssetFilters) {
  const searchParams = new URLSearchParams();
  if (filters.query.trim()) searchParams.set("q", filters.query.trim());
  if (filters.kind !== "all") searchParams.set("kind", filters.kind);
  if (filters.status !== "active") searchParams.set("status", filters.status);
  return searchParams;
}

export function profileFieldsFor(kind: DigitalAssetKind) {
  return DIGITAL_ASSET_PROFILE_FIELDS[kind];
}

export function filterDigitalAssets(assets: DigitalAsset[], filters: DigitalAssetFilters) {
  const query = filters.query.trim().toLocaleLowerCase("zh-CN");
  return assets.filter((asset) => {
    if (filters.kind !== "all" && asset.kind !== filters.kind) return false;
    if (filters.status !== "all" && asset.status !== filters.status) return false;
    if (!query) return true;
    return [asset.name, asset.summary, ...asset.aliases, ...asset.tags].some((value) => value.toLocaleLowerCase("zh-CN").includes(query));
  });
}

export function digitalAssetReferencePreview(assetId: string, assetName: string, references: DigitalAssetReference[], activeId: string | null) {
  if (!activeId || !references.some((reference) => reference.id === activeId)) return null;
  return {
    activeId,
    items: references.map((reference) => ({
      id: reference.id,
      src: `/api/digital-assets/${assetId}/references/${reference.id}/file`,
      alt: `${assetName} 的${reference.label}`,
    })),
  };
}
