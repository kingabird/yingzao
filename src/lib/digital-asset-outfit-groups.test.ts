import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { addDigitalAssetReference, archiveDigitalAsset, assignDigitalAssetOutfitGroup, createDigitalAsset, getDigitalAssetById, removeDigitalAssetReference, saveDigitalAssetOutfitGroup, updateDigitalAssetReference } from "./digital-assets";
import { outfitGroupReferences, UNGROUPED_OUTFIT_ID } from "./digital-asset-outfit-groups";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-outfit-groups-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const options = { storagePath: join(root, "assets.json"), mediaRoot: join(root, "media") };
  const asset = await createDigitalAsset({ name: "黎雾", kind: "character" }, options);
  const source = await createDigitalAsset({ name: "棕白夏日", kind: "outfit" }, options);
  for (const id of ["front", "back", "detail"]) await addDigitalAssetReference(asset.id, { name: `${id}.png`, label: id, role: "outfit", type: "image/png", bytes: new Uint8Array([1, 2, 3]) }, { ...options, idFactory: () => id });
  return { options, asset: (await getDigitalAssetById(asset.id, options.storagePath))!, source };
}

test("legacy outfits stay ungrouped; grouping is atomic and preserves files and existing reference metadata", async (t) => {
  const { asset, source, options } = await fixture(t);
  assert.equal(outfitGroupReferences(asset, UNGROUPED_OUTFIT_ID).length, 3);
  const grouped = await saveDigitalAssetOutfitGroup(asset.id, { name: "棕白夏日", referenceIds: ["front", "back"], sourceAssetId: source.id, coverReferenceId: "back" }, options);
  const group = grouped.outfitGroups![0];
  assert.equal(group.coverReferenceId, "back");
  assert.equal(group.sourceAssetId, source.id);
  assert.equal(grouped.revision, asset.revision + 1);
  assert.deepEqual(outfitGroupReferences(grouped, group.id).map((ref) => ref.id), ["front", "back"]);
  assert.deepEqual(grouped.references.map((reference) => { const ref = { ...reference }; delete ref.outfitGroupId; return ref; }), asset.references);
  assert.equal((await readdir(join(options.mediaRoot, "digital-assets", asset.id))).length, 3);
  const snapshot = await readFile(options.storagePath, "utf8");
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误", referenceIds: ["front", "foreign"] }, options), /参考图/);
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误", referenceIds: ["detail"], coverReferenceId: "front" }, options), /封面/);
  assert.equal(await readFile(options.storagePath, "utf8"), snapshot);
});

test("moving, recategorizing and deleting images repairs covers without changing historical links", async (t) => {
  const { asset, options } = await fixture(t);
  let current = await saveDigitalAssetOutfitGroup(asset.id, { name: "第一套", referenceIds: ["front", "back"], coverReferenceId: "front" }, options);
  const first = current.outfitGroups![0].id;
  current = await saveDigitalAssetOutfitGroup(asset.id, { name: "第二套", referenceIds: ["detail"] }, options);
  const second = current.outfitGroups![1].id;
  current = await assignDigitalAssetOutfitGroup(asset.id, ["front"], second, options);
  assert.equal(current.outfitGroups![0].coverReferenceId, "back");
  assert.equal(current.references.find((ref) => ref.id === "front")?.outfitGroupId, second);
  current = (await updateDigitalAssetReference(asset.id, "back", { role: "identity" }, options))!;
  assert.equal(current.outfitGroups!.find((group) => group.id === first)?.coverReferenceId, undefined);
  assert.equal(current.references.find((ref) => ref.id === "back")?.outfitGroupId, undefined);
  current = (await removeDigitalAssetReference(asset.id, "detail", options))!;
  assert.equal(current.outfitGroups![1].coverReferenceId, "front");
  current = await assignDigitalAssetOutfitGroup(asset.id, ["front"], null, options);
  assert.equal(current.outfitGroups![1].coverReferenceId, undefined);
  assert.equal(outfitGroupReferences(current, UNGROUPED_OUTFIT_ID).length, 1);
});

test("group writes reject foreign groups, non-outfit images, archived owners and invalid sources", async (t) => {
  const { asset, source, options } = await fixture(t);
  const other = await createDigitalAsset({ name: "另一个人", kind: "character" }, options);
  const foreign = await saveDigitalAssetOutfitGroup(other.id, { name: "别人的穿搭" }, options);
  const groupId = foreign.outfitGroups![0].id;
  await assert.rejects(assignDigitalAssetOutfitGroup(asset.id, ["front"], groupId, options), /套组/);
  await assert.rejects(saveDigitalAssetOutfitGroup(source.id, { name: "错误" }, options), /人物/);
  await updateDigitalAssetReference(asset.id, "detail", { role: "identity" }, options);
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误", referenceIds: ["detail"] }, options), /固定穿搭/);
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误", sourceAssetId: other.id }, options), /服饰/);
  await archiveDigitalAsset(source.id, true, options);
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误", sourceAssetId: source.id }, options), /服饰/);
  await archiveDigitalAsset(asset.id, true, options);
  await assert.rejects(saveDigitalAssetOutfitGroup(asset.id, { name: "错误" }, options), /归档/);
});

test("uploads join an existing group atomically and select its first image as cover", async (t) => {
  const { asset, source, options } = await fixture(t);
  const grouped = await saveDigitalAssetOutfitGroup(asset.id, { name: "空套组", sourceAssetId: source.id }, options);
  const groupId = grouped.outfitGroups![0].id;
  await archiveDigitalAsset(source.id, true, options);
  const input = { name: "new.png", label: "新正面", role: "outfit", type: "image/png", bytes: new Uint8Array([4, 5]), outfitGroupId: groupId };
  const ref = await addDigitalAssetReference(asset.id, input, options);
  assert.equal(ref.outfitGroupId, groupId);
  const current = (await getDigitalAssetById(asset.id, options.storagePath))!;
  assert.equal(current.outfitGroups![0].coverReferenceId, ref.id);
  assert.equal(current.outfitGroups![0].sourceAssetId, source.id);
  const files = await readdir(join(options.mediaRoot, "digital-assets", asset.id));
  await assert.rejects(addDigitalAssetReference(asset.id, { ...input, outfitGroupId: "foreign" }, options), /套组/);
  await assert.rejects(addDigitalAssetReference(asset.id, { ...input, role: "identity" }, options), /固定穿搭/);
  assert.deepEqual(await readdir(join(options.mediaRoot, "digital-assets", asset.id)), files);
});
