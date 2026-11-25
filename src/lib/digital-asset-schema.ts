export type DigitalAssetKind = "character" | "outfit" | "product" | "architecture";

export const DIGITAL_ASSET_KIND_LABELS: Record<DigitalAssetKind, string> = {
  character: "人物",
  outfit: "服饰",
  product: "产品",
  architecture: "建筑",
};

export type DigitalAssetReferenceCategory = { key: string; label: string };

export const DIGITAL_ASSET_REFERENCE_CATEGORIES = {
  character: [
    { key: "identity", label: "身份标准照" },
    { key: "expression", label: "标准表情" },
    { key: "pose", label: "动作姿态" },
    { key: "outfit", label: "固定穿搭" },
    { key: "application", label: "平台应用" },
    { key: "other", label: "未分类" },
  ],
  outfit: [
    { key: "hero", label: "穿搭主图" },
    { key: "front", label: "正面结构" },
    { key: "back", label: "背面结构" },
    { key: "detail", label: "局部细节" },
    { key: "wearing", label: "上身效果" },
    { key: "other", label: "未分类" },
  ],
  product: [
    { key: "hero", label: "产品主图" },
    { key: "angle", label: "角度视图" },
    { key: "detail", label: "结构细节" },
    { key: "material", label: "材质工艺" },
    { key: "application", label: "应用场景" },
    { key: "other", label: "未分类" },
  ],
  architecture: [
    { key: "exterior", label: "建筑外观" },
    { key: "interior", label: "室内空间" },
    { key: "layout", label: "布局动线" },
    { key: "detail", label: "构造细节" },
    { key: "environment", label: "环境关系" },
    { key: "other", label: "未分类" },
  ],
} as const satisfies Record<DigitalAssetKind, readonly DigitalAssetReferenceCategory[]>;

const LEGACY_REFERENCE_CATEGORY_ALIASES: Record<DigitalAssetKind, Record<string, string>> = {
  character: { face: "identity", profile: "identity", full: "pose", detail: "identity", interior: "other" },
  outfit: {},
  product: { face: "hero", profile: "angle", full: "angle", interior: "application" },
  architecture: { face: "exterior", profile: "exterior", full: "exterior" },
};

export function referenceCategoriesFor(kind: DigitalAssetKind) {
  return DIGITAL_ASSET_REFERENCE_CATEGORIES[kind];
}

export function canonicalReferenceCategory(kind: DigitalAssetKind, role: string) {
  const categories = referenceCategoriesFor(kind);
  if (categories.some((category) => category.key === role)) return role;
  return LEGACY_REFERENCE_CATEGORY_ALIASES[kind][role] || "other";
}

export function referenceCategoryLabel(kind: DigitalAssetKind, role: string) {
  const canonical = canonicalReferenceCategory(kind, role);
  return referenceCategoriesFor(kind).find((category) => category.key === canonical)?.label || "未分类";
}

export function isReferenceCategory(kind: DigitalAssetKind, role: string) {
  return referenceCategoriesFor(kind).some((category) => category.key === role);
}

export const DIGITAL_ASSET_PROFILE_FIELDS = {
  character: [
    { key: "appearance", label: "外貌识别点" },
    { key: "outfit", label: "服装造型" },
    { key: "personality", label: "性格气质" },
    { key: "background", label: "身份背景" },
    { key: "consistency", label: "一致性要求" },
    { key: "avoid", label: "避免偏差" },
  ],
  outfit: [
    { key: "components", label: "服装构成" },
    { key: "colors", label: "核心颜色" },
    { key: "silhouette", label: "版型与廓形" },
    { key: "materials", label: "面料与纹理" },
    { key: "keyDetails", label: "必须保持的细节" },
    { key: "avoid", label: "避免偏差" },
  ],
  product: [
    { key: "brandModel", label: "品牌与型号" },
    { key: "purpose", label: "用途" },
    { key: "form", label: "造型" },
    { key: "color", label: "颜色" },
    { key: "materials", label: "材质" },
    { key: "scale", label: "尺寸比例" },
    { key: "keyDetails", label: "关键细节" },
    { key: "immutable", label: "不可改变项" },
  ],
  architecture: [
    { key: "locationType", label: "位置与类型" },
    { key: "style", label: "建筑风格" },
    { key: "exterior", label: "外观结构" },
    { key: "materials", label: "材质" },
    { key: "layout", label: "空间布局" },
    { key: "environment", label: "环境关系" },
    { key: "landmarks", label: "标志性细节" },
  ],
} as const satisfies Record<DigitalAssetKind, readonly { key: string; label: string }[]>;
