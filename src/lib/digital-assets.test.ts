import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createVideoProject } from "./video-projects";
import {
  DigitalAssetValidationError,
  addDigitalAssetReference,
  archiveDigitalAsset,
  buildDigitalAssetContext,
  createDigitalAsset,
  createDigitalAssetWithReference,
  getDigitalAssetById,
  listDigitalAssets,
  removeDigitalAssetReference,
  removeDigitalAssetLink,
  removePromptLinksFromDigitalAssets,
  updateDigitalAsset,
  updateDigitalAssetReference,
  upsertDigitalAssetLink,
} from "./digital-assets";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-digital-assets-"));
  return {
    root,
    storagePath: join(root, "digital-assets.json"),
    mediaRoot: join(root, "media"),
    promptStoragePath: join(root, "prompts.json"),
    projectStoragePath: join(root, "creative-projects.json"),
    videoProjectStoragePath: join(root, "video-projects.json"),
  };
}

const characterInput = {
  name: "洛一",
  kind: "character" as const,
  summary: "品牌故事中的主角",
  aliases: ["Luo Yi"],
  tags: ["主角", "写实"],
  profile: { appearance: "短发，左眼下方有痣", consistency: "发型与面部识别点保持一致" },
};

test("creates typed assets concurrently without losing data and assigns stable fallback slugs", async () => {
  const { storagePath } = await fixture();
  const [first, second] = await Promise.all([
    createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a", now: () => "2026-08-07T10:00:00.000Z" }),
    createDigitalAsset({ ...characterInput, aliases: [] }, { storagePath, idFactory: () => "asset-b", now: () => "2026-08-07T10:01:00.000Z" }),
  ]);

  assert.deepEqual(new Set([first.slug, second.slug]), new Set(["asset-asset-a", "asset-asset-b"]));
  assert.equal((await listDigitalAssets(storagePath)).length, 2);
  assert.equal(JSON.parse(await readFile(storagePath, "utf8")).assets.length, 2);
});

test("normalizes only profile fields allowed for the selected kind", async () => {
  const { storagePath } = await fixture();
  await assert.rejects(
    createDigitalAsset({ ...characterInput, profile: { appearance: "短发", materials: "玻璃" } }, { storagePath }),
    (error) => error instanceof DigitalAssetValidationError && /人物资产不支持字段 materials/.test(error.message),
  );

  const product = await createDigitalAsset({
    name: "Orbit One",
    kind: "product",
    summary: "桌面音箱",
    aliases: [],
    tags: ["音箱"],
    profile: { brandModel: "Orbit One", materials: "阳极氧化铝", immutable: "环形灯带不可移除" },
  }, { storagePath, idFactory: () => "product-a" });

  assert.deepEqual(product.profile, { brandModel: "Orbit One", materials: "阳极氧化铝", immutable: "环形灯带不可移除" });
  assert.equal(product.source.type, "manual");
  assert.equal(product.revision, 1);
});

test("creates reusable outfit assets with their controlled profile", async () => {
  const { storagePath } = await fixture();
  const outfit = await createDigitalAsset({
    name: "棕白夏日穿搭",
    kind: "outfit",
    summary: "轻盈夏日造型",
    tags: ["夏日", "棕白"],
    profile: {
      components: "白色吊带上衣、棕色裹身裙",
      colors: "象牙白、暖棕",
      silhouette: "收腰、下摆舒展",
      materials: "棉麻与轻薄垂坠面料",
      keyDetails: "保留不对称裹身结构",
      avoid: "不要改成连体裙",
    },
  }, { storagePath, idFactory: () => "outfit-a" });

  assert.equal(outfit.kind, "outfit");
  assert.equal(outfit.profile.keyDetails, "保留不对称裹身结构");
  await assert.rejects(
    createDigitalAsset({ name: "错误服饰", kind: "outfit", profile: { appearance: "人物外貌" } }, { storagePath }),
    (error) => error instanceof DigitalAssetValidationError && /服饰资产不支持字段 appearance/.test(error.message),
  );
});

test("editing increments revision while archive and restore preserve identity", async () => {
  const { storagePath } = await fixture();
  const created = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const updated = await updateDigitalAsset(created.id, { ...characterInput, summary: "更新后的主角设定" }, { storagePath });
  assert.equal(updated?.revision, 2);
  assert.equal(updated?.summary, "更新后的主角设定");

  const archived = await archiveDigitalAsset(created.id, true, { storagePath });
  assert.equal(archived?.status, "archived");
  assert.equal(archived?.revision, 3);
  const restored = await archiveDigitalAsset(created.id, false, { storagePath });
  assert.equal(restored?.status, "active");
  assert.equal(restored?.revision, 4);
});

test("stores owned references and rejects unsupported image types", async () => {
  const { storagePath, mediaRoot } = await fixture();
  const asset = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const reference = await addDigitalAssetReference(asset.id, {
    name: "front.png",
    type: "image/png",
    bytes: new Uint8Array([1, 2, 3]),
    label: "正面",
    role: "face",
  }, { storagePath, mediaRoot, idFactory: () => "ref-a" });

  assert.equal(reference.fileName, "ref-a.png");
  assert.deepEqual([...await readFile(join(mediaRoot, "digital-assets", asset.id, reference.fileName))], [1, 2, 3]);
  assert.equal((await getDigitalAssetById(asset.id, storagePath))?.references.length, 1);
  await assert.rejects(addDigitalAssetReference(asset.id, { name: "note.txt", type: "text/plain", bytes: new Uint8Array([1]), label: "说明", role: "other" }, { storagePath, mediaRoot }), /仅支持/);
});

test("links a confirmed character outfit reference to one active outfit asset", async () => {
  const { storagePath, mediaRoot } = await fixture();
  const character = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "character-a" });
  const outfit = await createDigitalAsset({ name: "棕白夏日穿搭", kind: "outfit" }, { storagePath, idFactory: () => "outfit-a" });
  const product = await createDigitalAsset({ name: "手提包", kind: "product" }, { storagePath, idFactory: () => "product-a" });

  const reference = await addDigitalAssetReference(character.id, {
    name: "confirmed.png",
    type: "image/png",
    bytes: new Uint8Array([1, 2]),
    label: "棕白夏日固定穿搭",
    role: "outfit",
    sourceAssetId: outfit.id,
  }, { storagePath, mediaRoot, idFactory: () => "fixed-look-a" });

  assert.equal(reference.sourceAssetId, outfit.id);
  await assert.rejects(addDigitalAssetReference(character.id, {
    name: "wrong.png", type: "image/png", bytes: new Uint8Array([1]), label: "错误来源", role: "outfit", sourceAssetId: product.id,
  }, { storagePath, mediaRoot }), /来源必须是使用中的服饰资产/);
  await assert.rejects(addDigitalAssetReference(character.id, {
    name: "wrong-role.png", type: "image/png", bytes: new Uint8Array([1]), label: "错误分类", role: "identity", sourceAssetId: outfit.id,
  }, { storagePath, mediaRoot }), /只有人物固定穿搭可以关联来源服饰/);
  await archiveDigitalAsset(outfit.id, true, { storagePath });
  await assert.rejects(addDigitalAssetReference(character.id, {
    name: "archived.png", type: "image/png", bytes: new Uint8Array([1]), label: "归档来源", role: "outfit", sourceAssetId: outfit.id,
  }, { storagePath, mediaRoot }), /来源必须是使用中的服饰资产/);
});

test("updates one reference category without replacing its image", async () => {
  const { storagePath, mediaRoot } = await fixture();
  const asset = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const reference = await addDigitalAssetReference(asset.id, { name: "pose.png", type: "image/png", bytes: new Uint8Array([1, 2]), label: "站姿", role: "other" }, { storagePath, mediaRoot, idFactory: () => "ref-a" });
  const updated = await updateDigitalAssetReference(asset.id, reference.id, { role: "pose" }, { storagePath, now: () => "2026-08-07T12:00:00.000Z" });
  assert.equal(updated?.references[0].role, "pose");
  assert.equal(updated?.references[0].fileName, reference.fileName);
  assert.equal(updated?.references[0].label, "站姿");
  assert.equal(updated?.revision, 3);
  assert.deepEqual([...await readFile(join(mediaRoot, "digital-assets", asset.id, reference.fileName))], [1, 2]);
});

test("deletes an owned reference file and removes it from every link", async () => {
  const { storagePath, mediaRoot, promptStoragePath, videoProjectStoragePath } = await fixture();
  await writeFile(promptStoragePath, `${JSON.stringify({ prompts: [{ id: "prompt-1" }] })}\n`);
  const videoProject = await createVideoProject({ title: "视频项目", brief: "测试", aspectRatio: "16:9", targetDurationSec: 15 }, { storagePath: videoProjectStoragePath, idFactory: () => "video-1" });
  const asset = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const reference = await addDigitalAssetReference(asset.id, {
    name: "front.png",
    type: "image/png",
    bytes: new Uint8Array([1, 2, 3]),
    label: "正面",
    role: "face",
  }, { storagePath, mediaRoot, idFactory: () => "ref-a" });
  await upsertDigitalAssetLink(asset.id, {
    targetType: "prompt",
    targetId: "prompt-1",
    role: "主角",
    note: "保持身份",
    referenceIds: [reference.id],
  }, { storagePath, mediaRoot, promptStoragePath });
  await upsertDigitalAssetLink(asset.id, {
    targetType: "video-project",
    targetId: videoProject.id,
    role: "主角",
    note: "保持身份",
    referenceIds: [reference.id],
  }, { storagePath, mediaRoot, videoProjectStoragePath });

  const deleted = await removeDigitalAssetReference(asset.id, reference.id, { storagePath, mediaRoot, now: () => "2026-08-07T13:00:00.000Z" });

  assert.equal(deleted?.references.length, 0);
  assert.deepEqual(deleted?.promptLinks[0].referenceIds, []);
  assert.deepEqual(deleted?.videoProjectLinks[0].referenceIds, []);
  assert.equal(deleted?.revision, 5);
  await assert.rejects(readFile(join(mediaRoot, "digital-assets", asset.id, reference.fileName)), (error: NodeJS.ErrnoException) => error.code === "ENOENT");
  assert.equal(await removeDigitalAssetReference(asset.id, "missing", { storagePath, mediaRoot }), undefined);
});

test("creates a sourced asset and its owned reference as one published record", async () => {
  const { storagePath, mediaRoot } = await fixture();
  const asset = await createDigitalAssetWithReference({
    ...characterInput,
    source: { type: "prompt-result", parentId: "prompt-1", targetId: "result-1", originalUrl: "/generated/prompts/prompt-1/result.png" },
  }, {
    name: "result.png",
    type: "image/png",
    bytes: new Uint8Array([9, 8, 7]),
    label: "正面参考",
    role: "face",
  }, { storagePath, mediaRoot, idFactory: () => "asset-source", referenceIdFactory: () => "ref-source" });

  assert.equal(asset.revision, 1);
  assert.equal(asset.references[0].id, "ref-source");
  assert.deepEqual([...await readFile(join(mediaRoot, "digital-assets", asset.id, "ref-source.png"))], [9, 8, 7]);
  assert.equal((await listDigitalAssets(storagePath)).length, 1);
});

test("removes one prompt from every digital asset link without touching other targets", async () => {
  const { storagePath, promptStoragePath } = await fixture();
  await writeFile(promptStoragePath, `${JSON.stringify({ prompts: [{ id: "prompt-1" }, { id: "prompt-2" }] })}\n`);
  const first = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const second = await createDigitalAsset({ ...characterInput, name: "洛二" }, { storagePath, idFactory: () => "asset-b" });
  const options = { storagePath, promptStoragePath, now: () => "2026-08-19T10:00:00.000Z" };
  await upsertDigitalAssetLink(first.id, { targetType: "prompt", targetId: "prompt-1", role: "主角", note: "" }, options);
  await upsertDigitalAssetLink(first.id, { targetType: "prompt", targetId: "prompt-2", role: "备选", note: "" }, options);
  await upsertDigitalAssetLink(second.id, { targetType: "prompt", targetId: "prompt-1", role: "配角", note: "" }, options);

  assert.equal(await removePromptLinksFromDigitalAssets("prompt-1", { storagePath, now: () => "2026-08-19T11:00:00.000Z" }), 2);
  assert.deepEqual((await getDigitalAssetById(first.id, storagePath))?.promptLinks.map((link) => link.targetId), ["prompt-2"]);
  assert.deepEqual((await getDigitalAssetById(second.id, storagePath))?.promptLinks, []);
  assert.equal((await getDigitalAssetById(first.id, storagePath))?.revision, 4);
  assert.equal((await getDigitalAssetById(second.id, storagePath))?.revision, 3);

  assert.equal(await removePromptLinksFromDigitalAssets("prompt-1", { storagePath }), 0);
  assert.equal((await getDigitalAssetById(first.id, storagePath))?.revision, 4);
});

test("stores video project links in their own namespace and validates the target", async () => {
  const { storagePath, videoProjectStoragePath } = await fixture();
  const videoProject = await createVideoProject(
    { title: "离岛来信", brief: "海岛叙事", aspectRatio: "16:9", targetDurationSec: 15 },
    { storagePath: videoProjectStoragePath, idFactory: () => "video-project-1" },
  );
  const asset = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  const options = { storagePath, videoProjectStoragePath, now: () => "2026-08-19T10:00:00.000Z" } as never;

  await upsertDigitalAssetLink(asset.id, {
    targetType: "video-project" as never,
    targetId: videoProject.id,
    role: "主角",
    note: "保持人物身份",
    referenceIds: [],
  }, options);

  const linked = await getDigitalAssetById(asset.id, storagePath);
  assert.equal(linked?.projectLinks.length, 0);
  assert.deepEqual(linked?.videoProjectLinks, [{
    targetId: videoProject.id,
    role: "主角",
    note: "保持人物身份",
    referenceIds: [],
    createdAt: "2026-08-19T10:00:00.000Z",
  }]);
  await assert.rejects(
    upsertDigitalAssetLink(asset.id, { targetType: "video-project" as never, targetId: "missing", role: "", note: "" }, options),
    /视频项目不存在/,
  );
});

test("builds stable context snapshots and blocks archived or incomplete assets", async () => {
  const { storagePath, mediaRoot, promptStoragePath, projectStoragePath } = await fixture();
  await writeFile(promptStoragePath, `${JSON.stringify({ prompts: [{ id: "prompt-1" }] })}\n`);
  await writeFile(projectStoragePath, `${JSON.stringify({ projects: [] })}\n`);
  const asset = await createDigitalAsset(characterInput, { storagePath, idFactory: () => "asset-a" });
  await addDigitalAssetReference(asset.id, { name: "front.png", type: "image/png", bytes: new Uint8Array([1]), label: "正面", role: "face" }, { storagePath, mediaRoot, idFactory: () => "ref-a" });
  await addDigitalAssetReference(asset.id, { name: "profile.png", type: "image/png", bytes: new Uint8Array([2]), label: "侧面", role: "profile" }, { storagePath, mediaRoot, idFactory: () => "ref-b" });
  const options = { storagePath, mediaRoot, promptStoragePath, projectStoragePath };
  await upsertDigitalAssetLink(asset.id, { targetType: "prompt", targetId: "prompt-1", role: "主角", note: "作为画面中心" }, options);

  const textOnlyContext = await buildDigitalAssetContext({ targetType: "prompt", targetId: "prompt-1" }, options);
  assert.doesNotMatch(textOnlyContext.text, /参考图：/);
  assert.deepEqual(textOnlyContext.snapshots[0].referenceIds, []);

  await upsertDigitalAssetLink(asset.id, { targetType: "prompt", targetId: "prompt-1", role: "主角", note: "作为画面中心", referenceIds: ["ref-a"] }, options);
  const context = await buildDigitalAssetContext({ targetType: "prompt", targetId: "prompt-1" }, options);
  assert.match(context.text, /数字资产：洛一（人物）/);
  assert.match(context.text, /用途：主角/);
  assert.match(context.text, /外貌识别点：短发，左眼下方有痣/);
  assert.match(context.text, /正面（身份标准照/);
  assert.doesNotMatch(context.text, /侧面（身份标准照/);
  assert.deepEqual(context.snapshots[0], {
    assetId: "asset-a",
    revision: 5,
    name: "洛一",
    kind: "character",
    profile: { appearance: "短发，左眼下方有痣", consistency: "发型与面部识别点保持一致" },
    referenceIds: ["ref-a"],
    role: "主角",
    note: "作为画面中心",
  });

  await assert.rejects(upsertDigitalAssetLink(asset.id, { targetType: "prompt", targetId: "prompt-1", role: "", note: "", referenceIds: ["missing"] }, options), /参考图不属于/);

  await archiveDigitalAsset(asset.id, true, { storagePath });
  await assert.rejects(buildDigitalAssetContext({ targetType: "prompt", targetId: "prompt-1" }, options), /洛一.*已归档/);
});
