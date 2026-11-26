import { requestJson } from "./api-client";
import type { DigitalAssetUsage } from "./digital-assets";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetLinkInput, DigitalAssetOutfitGroupInput, DigitalAssetReference } from "./digital-asset-types";
import type { DigitalAssetSourceRequest } from "./digital-asset-api";

const assetPath = (id: string) => `/api/digital-assets/${encodeURIComponent(id)}`;
function mutate(path: string, method: string, body: unknown, fallbackMessage: string, fetcher: typeof fetch) {
  return requestJson<DigitalAsset>(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, { fallbackMessage, fetcher });
}

export function getDigitalAssetDeletionUsages(id: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ usages: DigitalAssetUsage[] }>(assetPath(id) + "?usage=1", { cache: "no-store" }, { fallbackMessage: "无法检查资产引用", fetcher });
}

export function deleteDigitalAssetRecord(id: string, expectedRevision: number, fetcher: typeof fetch = fetch) {
  return requestJson<{ deleted: true; mediaCleanupPending: boolean }>(assetPath(id), {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirmed: true, expectedRevision }),
  }, { fallbackMessage: "无法删除数字资产", fetcher });
}

export function getDigitalAssetRecord(id: string, fetcher: typeof fetch = fetch) {
  return requestJson<DigitalAsset>(assetPath(id), { cache: "no-store" }, { fallbackMessage: "无法刷新资产资料", fetcher });
}

export function createDigitalAssetRecord(input: DigitalAssetInput & { sourceRequest?: DigitalAssetSourceRequest; referenceLabel?: string; referenceRole?: string }, fetcher: typeof fetch = fetch) {
  return mutate("/api/digital-assets", "POST", input, "无法创建数字资产", fetcher);
}

export function updateDigitalAssetRecord(id: string, input: DigitalAssetInput, expectedRevision: number, fetcher: typeof fetch = fetch) {
  return mutate(assetPath(id), "PUT", { ...input, expectedRevision }, "无法保存资产档案", fetcher);
}

export function setDigitalAssetArchived(id: string, archived: boolean, expectedRevision: number, fetcher: typeof fetch = fetch) {
  return mutate(assetPath(id), "PATCH", { archived, expectedRevision }, "无法更新归档状态", fetcher);
}

export function uploadDigitalAssetReference(id: string, form: FormData, fetcher: typeof fetch = fetch) {
  return requestJson<DigitalAssetReference>(`${assetPath(id)}/references`, { method: "POST", body: form }, { fallbackMessage: "无法保存参考图", fetcher });
}

export function setDigitalAssetReferenceCategory(id: string, referenceId: string, role: string, fetcher: typeof fetch = fetch) {
  return mutate(`${assetPath(id)}/references/${encodeURIComponent(referenceId)}`, "PATCH", { role }, "无法更新参考图分类", fetcher);
}

export function deleteDigitalAssetReference(id: string, referenceId: string, fetcher: typeof fetch = fetch) {
  return requestJson<DigitalAsset>(`${assetPath(id)}/references/${encodeURIComponent(referenceId)}`, { method: "DELETE" }, { fallbackMessage: "无法删除参考图", fetcher });
}

export function saveDigitalAssetLink(id: string, input: DigitalAssetLinkInput, fetcher: typeof fetch = fetch) {
  return mutate(`${assetPath(id)}/links`, "POST", input, "无法保存关联", fetcher);
}

export function deleteDigitalAssetLink(id: string, input: Pick<DigitalAssetLinkInput, "targetType" | "targetId">, fetcher: typeof fetch = fetch) {
  return mutate(`${assetPath(id)}/links`, "DELETE", input, "无法移除关联", fetcher);
}

export function saveDigitalAssetOutfit(id: string, input: DigitalAssetOutfitGroupInput, fetcher: typeof fetch = fetch) {
  return mutate(`${assetPath(id)}/outfit-groups`, "POST", input, "无法保存穿搭", fetcher);
}

export function assignDigitalAssetOutfit(id: string, input: { referenceIds: string[]; groupId: string | null }, fetcher: typeof fetch = fetch) {
  return mutate(`${assetPath(id)}/outfit-groups`, "PATCH", input, "无法保存穿搭", fetcher);
}

export function revealDigitalAssetFolder(id: string, fetcher: typeof fetch = fetch) {
  return requestJson<{ opened: boolean }>(`${assetPath(id)}/reveal-folder`, { method: "POST" }, { fallbackMessage: "无法打开数字资产文件夹", fetcher });
}
