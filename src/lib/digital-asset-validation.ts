import { DIGITAL_ASSET_KIND_LABELS, DIGITAL_ASSET_PROFILE_FIELDS } from "./digital-asset-schema";
import type { DigitalAsset, DigitalAssetInput, DigitalAssetReferenceInput, DigitalAssetSource } from "./digital-asset-types";

export class DigitalAssetValidationError extends Error {}

const imageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
} as const;

export const MAX_DIGITAL_ASSET_IMAGE_BYTES = 20 * 1024 * 1024;

export function requiredText(value: unknown, field: string) {
  if (typeof value !== "string" || !value.trim()) throw new DigitalAssetValidationError(`${field}不能为空`);
  return value.trim();
}

export function optionalText(value: unknown, field: string) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new DigitalAssetValidationError(`${field}必须是文本`);
  return value.trim();
}

export function textArray(value: unknown, field: string) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) throw new DigitalAssetValidationError(`${field}必须是文本列表`);
  return [...new Set(value.map((item) => item.trim()).filter(Boolean))];
}

function normalizeSource(value: DigitalAssetSource | undefined): DigitalAssetSource {
  if (!value) return { type: "manual" };
  if (!["manual", "prompt-result", "external"].includes(value.type)) throw new DigitalAssetValidationError("资产来源无效");
  return {
    type: value.type,
    ...(value.targetId ? { targetId: requiredText(value.targetId, "来源编号") } : {}),
    ...(value.parentId ? { parentId: requiredText(value.parentId, "来源父级编号") } : {}),
    ...(value.originalUrl ? { originalUrl: requiredText(value.originalUrl, "来源地址") } : {}),
  };
}

export function normalizeInput(value: DigitalAssetInput) {
  if (!value || typeof value !== "object") throw new DigitalAssetValidationError("数字资产格式无效");
  if (!(["character", "outfit", "product", "architecture"] as const).includes(value.kind)) throw new DigitalAssetValidationError("数字资产类型无效");
  const profile = value.profile || {};
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) throw new DigitalAssetValidationError("资产档案格式无效");
  const fields = DIGITAL_ASSET_PROFILE_FIELDS[value.kind];
  const allowed = new Set<string>(fields.map((field) => field.key));
  const kindLabel = DIGITAL_ASSET_KIND_LABELS[value.kind];
  for (const key of Object.keys(profile)) {
    if (!allowed.has(key)) throw new DigitalAssetValidationError(`${kindLabel}资产不支持字段 ${key}`);
  }
  const normalizedProfile: Record<string, string> = {};
  for (const field of fields) {
    const content = optionalText(profile[field.key], field.label);
    if (content) normalizedProfile[field.key] = content;
  }
  return {
    name: requiredText(value.name, "资产名称"),
    kind: value.kind,
    summary: optionalText(value.summary, "资产简介"),
    aliases: textArray(value.aliases, "资产别名"),
    tags: textArray(value.tags, "资产标签"),
    profile: normalizedProfile,
    source: normalizeSource(value.source),
  };
}

export function makeSlug(name: string, id: string) {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || `asset-${id.slice(0, 12)}`;
}

export function uniqueSlug(base: string, assets: DigitalAsset[]) {
  if (!assets.some((asset) => asset.slug === base)) return base;
  let index = 2;
  while (assets.some((asset) => asset.slug === `${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function validateReferenceInput(input: DigitalAssetReferenceInput) {
  const extension = imageTypes[input.type as keyof typeof imageTypes];
  if (!extension) throw new DigitalAssetValidationError("仅支持 JPEG、PNG、WebP、GIF 或 AVIF 图片");
  if (!input.bytes.byteLength) throw new DigitalAssetValidationError("参考图不能为空");
  if (input.bytes.byteLength > MAX_DIGITAL_ASSET_IMAGE_BYTES) throw new DigitalAssetValidationError("参考图不能超过 20 MB");
  return {
    extension,
    label: requiredText(input.label, "参考图名称"),
    role: optionalText(input.role, "参考图用途") || "other",
    sourceAssetId: optionalText(input.sourceAssetId, "来源服饰编号"),
    outfitGroupId: optionalText(input.outfitGroupId, "穿搭套组编号"),
  };
}
