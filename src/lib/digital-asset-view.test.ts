import assert from "node:assert/strict";
import test from "node:test";
import { digitalAssetReferencePreview, filterDigitalAssets, filtersFromSearchParams, filtersToSearchParams, profileFieldsFor } from "./digital-asset-view";
import { canonicalReferenceCategory, referenceCategoriesFor, referenceCategoryLabel } from "./digital-asset-schema";
import type { DigitalAsset, DigitalAssetReference } from "./digital-assets";

const base: DigitalAsset = {
  id: "asset-1",
  slug: "asset-1",
  href: "/digital-assets/asset-1",
  name: "洛一",
  kind: "character",
  summary: "品牌主角",
  aliases: ["Luo Yi"],
  tags: ["写实", "主角"],
  status: "active",
  source: { type: "manual" },
  profile: {},
  references: [],
  projectLinks: [],
  videoProjectLinks: [],
  promptLinks: [],
  revision: 1,
  createdAt: "2026-08-07T10:00:00.000Z",
  updatedAt: "2026-08-07T10:00:00.000Z",
};

test("filters assets by Chinese name alias tag kind and status", () => {
  const assets: DigitalAsset[] = [
    base,
    { ...base, id: "asset-2", name: "Orbit One", kind: "product", aliases: [], tags: ["音箱"], status: "archived" },
    { ...base, id: "asset-3", name: "山谷会馆", kind: "architecture", aliases: [], tags: ["木构"], status: "active" },
    { ...base, id: "asset-4", name: "棕白夏日穿搭", kind: "outfit", aliases: [], tags: ["夏日"], status: "active" },
  ];
  assert.deepEqual(filterDigitalAssets(assets, { query: "洛一", kind: "all", status: "active" }).map((asset) => asset.id), ["asset-1"]);
  assert.deepEqual(filterDigitalAssets(assets, { query: "luo yi", kind: "all", status: "all" }).map((asset) => asset.id), ["asset-1"]);
  assert.deepEqual(filterDigitalAssets(assets, { query: "音箱", kind: "product", status: "archived" }).map((asset) => asset.id), ["asset-2"]);
  assert.deepEqual(filterDigitalAssets(assets, { query: "", kind: "architecture", status: "active" }).map((asset) => asset.id), ["asset-3"]);
  assert.deepEqual(filterDigitalAssets(assets, { query: "", kind: "outfit", status: "active" }).map((asset) => asset.id), ["asset-4"]);
});

test("exposes the controlled field set for every asset kind", () => {
  assert.deepEqual(profileFieldsFor("character").map((field) => field.key), ["appearance", "outfit", "personality", "background", "consistency", "avoid"]);
  assert.equal(profileFieldsFor("product").at(-1)?.key, "immutable");
  assert.equal(profileFieldsFor("architecture").at(-1)?.key, "landmarks");
  assert.deepEqual(profileFieldsFor("outfit").map((field) => field.key), ["components", "colors", "silhouette", "materials", "keyDetails", "avoid"]);
});

test("normalizes and serializes shareable digital asset filters", () => {
  assert.deepEqual(filtersFromSearchParams({ q: "  主角  ", kind: "character", status: "archived" }), {
    query: "主角",
    kind: "character",
    status: "archived",
  });
  assert.deepEqual(filtersFromSearchParams({ kind: "unknown", status: "unknown" }), {
    query: "",
    kind: "all",
    status: "active",
  });
  assert.equal(filtersToSearchParams({ query: "主角", kind: "product", status: "all" }).toString(), "q=%E4%B8%BB%E8%A7%92&kind=product&status=all");
  assert.equal(filtersToSearchParams({ query: "", kind: "outfit", status: "active" }).toString(), "kind=outfit");
  assert.equal(filtersToSearchParams({ query: "", kind: "all", status: "active" }).toString(), "");
});

test("character and outfit references expose their production categories", () => {
  assert.deepEqual(referenceCategoriesFor("character").map((category) => category.label), ["身份标准照", "标准表情", "动作姿态", "固定穿搭", "平台应用", "未分类"]);
  assert.deepEqual(referenceCategoriesFor("outfit").map((category) => category.label), ["穿搭主图", "正面结构", "背面结构", "局部细节", "上身效果", "未分类"]);
  assert.equal(canonicalReferenceCategory("character", "face"), "identity");
  assert.equal(canonicalReferenceCategory("character", "full"), "pose");
  assert.equal(referenceCategoryLabel("character", "other"), "未分类");
});

test("reference preview contains only the current filtered references", () => {
  const references = [
    { id: "front", label: "正面" },
    { id: "side", label: "侧面" },
  ] as DigitalAssetReference[];

  assert.deepEqual(digitalAssetReferencePreview("asset-1", "人物甲", references, "side"), {
    activeId: "side",
    items: [
      { id: "front", src: "/api/digital-assets/asset-1/references/front/file", alt: "人物甲 的正面" },
      { id: "side", src: "/api/digital-assets/asset-1/references/side/file", alt: "人物甲 的侧面" },
    ],
  });
  assert.equal(digitalAssetReferencePreview("asset-1", "人物甲", references, "missing"), null);
});
