import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import test, { type TestContext } from "node:test";
import { AssetRevisionConflictError } from "./asset-revision";
import { createDigitalAsset, createDigitalAssetWithReference, getDigitalAssetById, listDigitalAssets, updateDigitalAsset, addDigitalAssetReference, deleteDigitalAsset, removeDigitalAssetReference, saveDigitalAssetOutfitGroup } from "./digital-assets";
import { createPoseAsset, getPoseAssetById, listPoseAssets, updatePoseAsset, addPoseVariant, removePoseVariant } from "./pose-assets";
import { PATCH as patchPose } from "../app/api/pose-assets/[id]/route";
import { DELETE as deleteAsset, GET as getAsset, PUT as putAsset } from "../app/api/digital-assets/[id]/route";

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-asset-storage-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, storagePath: join(root, "store.json"), mediaRoot: join(root, "media"), videoProjectStoragePath: join(root, "videos.json") };
}
const image = { name: "test.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), label: "参考", role: "neutral" as const };

for (const kind of ["pose", "digital"] as const) {
  test(`${kind}: legacy reads are non-writing, updates back up and recover malformed documents`, async t => {
    const options = await fixture(t);
    const initial = kind === "pose" ? await createPoseAsset({ name: "原资料" }, options) : await createDigitalAsset({ name: "原资料", kind: "character" }, options);
    const key = kind === "pose" ? "poses" : "assets";
    const legacy = JSON.stringify({ [key]: [initial] });
    await writeFile(options.storagePath, legacy);
    const read = () => kind === "pose" ? getPoseAssetById(initial.id, options.storagePath) : getDigitalAssetById(initial.id, options.storagePath);
    assert.equal((await read())?.name, "原资料");
    assert.equal(await readFile(options.storagePath, "utf8"), legacy);
    if (kind === "pose") await updatePoseAsset(initial.id, { name: "新资料" }, options);
    else await updateDigitalAsset(initial.id, { name: "新资料", kind: "character" }, options);
    const persisted = JSON.parse(await readFile(options.storagePath, "utf8"));
    assert.equal(persisted.schemaVersion, 1);
    assert.equal(persisted.revision, 1);
    assert.equal((await readdir(`${options.storagePath}.backups`)).length, 1);
    await writeFile(options.storagePath, JSON.stringify({ schemaVersion: 1, revision: 1, [key]: "broken" }));
    assert.equal((await read())?.name, "原资料");
    assert.ok((await readdir(options.root)).some(name => name.includes(".corrupt-")));
  });

  test(`${kind}: stale form revisions cannot overwrite current metadata`, async t => {
    const options = await fixture(t);
    if (kind === "pose") {
      const saved = await createPoseAsset({ name: "原资料" }, options);
      await updatePoseAsset(saved.id, { name: "最新资料" }, { ...options, expectedRevision: saved.revision });
      await assert.rejects(updatePoseAsset(saved.id, { name: "旧窗口" }, { ...options, expectedRevision: saved.revision }), AssetRevisionConflictError);
      assert.equal((await getPoseAssetById(saved.id, options.storagePath))?.name, "最新资料");
    } else {
      const saved = await createDigitalAsset({ name: "原资料", kind: "character" }, options);
      await updateDigitalAsset(saved.id, { name: "最新资料", kind: "character" }, { ...options, expectedRevision: saved.revision });
      await assert.rejects(updateDigitalAsset(saved.id, { name: "旧窗口", kind: "character" }, { ...options, expectedRevision: saved.revision }), AssetRevisionConflictError);
      assert.equal((await getDigitalAssetById(saved.id, options.storagePath))?.name, "最新资料");
    }
  });

  test(`${kind}: failed JSON commits roll back media additions and staged deletions`, async t => {
    const options = await fixture(t);
    const saved = kind === "pose" ? await createPoseAsset({ name: "资料" }, options) : await createDigitalAsset({ name: "资料", kind: "character" }, options);
    const add = () => kind === "pose" ? addPoseVariant(saved.id, image, options) : addDigitalAssetReference(saved.id, image, options);
    const reference = await add();
    const file = join(options.mediaRoot, kind === "pose" ? "pose-assets" : "digital-assets", saved.id, reference.fileName);
    const before = await readFile(options.storagePath, "utf8");
    // Fail the backup step before JSON replacement, after the media operation was staged.
    await rm(`${options.storagePath}.backups`, { recursive: true });
    await writeFile(`${options.storagePath}.backups`, "cannot create backup directory");
    await assert.rejects(add());
    assert.deepEqual(await readdir(join(file, "..")), [reference.fileName]);
    await assert.rejects(kind === "pose" ? removePoseVariant(saved.id, reference.id, options) : removeDigitalAssetReference(saved.id, reference.id, options));
    assert.deepEqual([...await readFile(file)], [1, 2, 3]);
    assert.equal(await readFile(options.storagePath, "utf8"), before);
    assert.deepEqual(await readdir(join(file, "..")), [reference.fileName]);
  });
}

test("creating an asset with a reference rolls back the new file if the index cannot commit", async t => {
  const options = await fixture(t);
  await createDigitalAsset({ name: "原资料", kind: "character" }, options);
  await writeFile(`${options.storagePath}.backups`, "blocked");
  await assert.rejects(createDigitalAssetWithReference({ name: "新资料", kind: "character" }, image, { ...options, idFactory: () => "new" }));
  assert.deepEqual(await readdir(join(options.mediaRoot, "digital-assets", "new")), []);
  assert.equal((await listDigitalAssets(options.storagePath)).length, 1);
});

test("independent processes keep every pose and digital asset update", async t => {
  const options = await fixture(t);
  const posePath = join(options.root, "poses.json");
  const assetPath = join(options.root, "assets.json");
  const code = `import { createPoseAsset } from './src/lib/pose-assets.ts';
    import { createDigitalAsset } from './src/lib/digital-assets.ts';
    for (let i = 0; i < 4; i++) {
      await createPoseAsset({name:'pose'}, {storagePath:process.argv[1]});
      await createDigitalAsset({name:'asset',kind:'character'}, {storagePath:process.argv[2]});
    }`;
  await Promise.all([0, 1, 2].map(() => promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code, posePath, assetPath], { cwd: process.cwd() })));
  assert.equal((await listPoseAssets(posePath)).length, 12);
  assert.equal((await listDigitalAssets(assetPath)).length, 12);
});

test("metadata APIs report stale revisions as 409 and invalid revisions as 400", async t => {
  const options = await fixture(t);
  const posePath = join(options.root, "poses.json");
  const digitalPath = join(options.root, "assets.json");
  const previous = { pose: process.env.YINGZAO_POSE_ASSETS_PATH, asset: process.env.YINGZAO_DIGITAL_ASSETS_PATH };
  process.env.YINGZAO_POSE_ASSETS_PATH = posePath;
  process.env.YINGZAO_DIGITAL_ASSETS_PATH = digitalPath;
  t.after(() => {
    for (const [key, value] of [["YINGZAO_POSE_ASSETS_PATH", previous.pose], ["YINGZAO_DIGITAL_ASSETS_PATH", previous.asset]]) {
      if (value === undefined) delete process.env[key!]; else process.env[key!] = value;
    }
  });
  const pose = await createPoseAsset({ name: "动作" });
  const asset = await createDigitalAsset({ name: "人物", kind: "character" });
  const request = (method: string, body: object) => new Request("http://localhost:3000/api/test", { method, headers: { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000" }, body: JSON.stringify(body) });
  for (const expectedRevision of [2, "invalid"]) {
    const expectedStatus = expectedRevision === 2 ? 409 : 400;
    assert.equal((await patchPose(request("PATCH", { name: "changed", expectedRevision }), { params: Promise.resolve({ id: pose.id }) })).status, expectedStatus);
    assert.equal((await putAsset(request("PUT", { name: "changed", kind: "character", expectedRevision }), { params: Promise.resolve({ id: asset.id }) })).status, expectedStatus);
  }
  assert.equal((await getPoseAssetById(pose.id))?.name, "动作");
  assert.equal((await getDigitalAssetById(asset.id))?.name, "人物");
});

test("asset deletion reports all references, including newly added and archived references", async t => {
  const options = await fixture(t);
  for (const [key, value] of Object.entries({
    YINGZAO_DIGITAL_ASSETS_PATH: options.storagePath,
    YINGZAO_VIDEO_PROJECTS_PATH: options.videoProjectStoragePath,
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }

  const outfit = await createDigitalAsset({ name: "服饰", kind: "outfit" }, options);
  const character = await createDigitalAsset({ name: "人物", kind: "character" }, options);
  const url = "http://localhost:3000/api/digital-assets/" + outfit.id;
  const context = { params: Promise.resolve({ id: outfit.id }) };
  const check = () => getAsset(new Request(url + "?usage=1"), context);
  const remove = (confirmed = true) => deleteAsset(new Request(url, {
    method: "DELETE",
    headers: { "content-type": "application/json", origin: "http://localhost:3000", host: "localhost:3000" },
    body: JSON.stringify({ confirmed, expectedRevision: outfit.revision }),
  }), context);

  assert.deepEqual(await (await check()).json(), { usages: [] });
  assert.equal((await remove(false)).status, 400);
  const withGroup = await saveDigitalAssetOutfitGroup(character.id, { name: "常用套装", sourceAssetId: outfit.id }, options);
  const reference = await addDigitalAssetReference(character.id, { ...image, label: "穿搭图", role: "outfit", sourceAssetId: outfit.id }, options);
  const currentCharacter = await getDigitalAssetById(character.id, options.storagePath);
  assert.ok(currentCharacter);
  const link = { role: "", note: "", referenceIds: [], createdAt: outfit.createdAt };
  const linkedOutfit = {
    ...outfit,
    revision: outfit.revision + 1,
    status: "archived",
    projectLinks: [{ ...link, targetId: "creative" }],
    videoProjectLinks: [{ ...link, targetId: "video" }],
    promptLinks: [{ ...link, targetId: "prompt" }],
  };
  await writeFile(options.storagePath, JSON.stringify({ assets: [linkedOutfit, { ...currentCharacter, status: "archived" }] }));

  const usages = [
    { type: "project", targetId: "creative" },
    { type: "video-project", targetId: "video" },
    { type: "prompt", targetId: "prompt" },
    { type: "outfit-group", targetId: character.id, name: character.name, slug: character.slug, usageId: withGroup.outfitGroups?.[0].id, label: "常用套装" },
    { type: "outfit-reference", targetId: character.id, name: character.name, slug: character.slug, usageId: reference.id, label: "穿搭图" },
  ];
  assert.deepEqual(await (await check()).json(), { usages });
  const response = await remove();
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "数字资产正在被引用，无法删除", code: "digital_asset_in_use", usages });
  assert.equal((await getDigitalAssetById(outfit.id, options.storagePath))?.revision, linkedOutfit.revision);
});

test("unreferenced asset deletion rolls back on storage failure and removes only library-owned copies", async t => {
  const options = await fixture(t);
  const asset = await createDigitalAssetWithReference({ name: "素材", kind: "product", source: { type: "prompt-result", parentId: "prompt", targetId: "result" } }, image, options);
  const directory = join(options.mediaRoot, "digital-assets", asset.id);
  const [reference] = asset.references;
  const file = join(directory, reference.fileName);
  const original = join(options.root, "original.png");
  const snapshot = join(options.root, "project-snapshot.png");
  const untracked = join(directory, "user-notes.txt");
  for (const preserved of [original, snapshot, untracked]) await writeFile(preserved, "keep");

  const deleteWithRevision = (expectedRevision: number) => deleteDigitalAsset(asset.id, { ...options, expectedRevision });
  await assert.rejects(deleteWithRevision(asset.revision + 1), AssetRevisionConflictError);
  await writeFile(options.storagePath + ".backups", "blocked");
  await assert.rejects(deleteWithRevision(asset.revision));
  assert.equal((await getDigitalAssetById(asset.id, options.storagePath))?.id, asset.id);
  assert.deepEqual([...await readFile(file)], [...image.bytes]);
  assert.deepEqual((await readdir(directory)).sort(), [reference.fileName, "user-notes.txt"].sort());

  await rm(options.storagePath + ".backups");
  assert.deepEqual(await deleteWithRevision(asset.revision), { deleted: true, mediaCleanupPending: false });
  assert.equal(await getDigitalAssetById(asset.id, options.storagePath), undefined);
  assert.equal(await deleteWithRevision(asset.revision), undefined);
  assert.deepEqual(await readdir(directory), ["user-notes.txt"]);
  for (const preserved of [original, snapshot, untracked]) assert.equal(await readFile(preserved, "utf8"), "keep");
});

test("asset deletion refuses reference paths that escape through a media symlink", async t => {
  const options = await fixture(t);
  const asset = await createDigitalAssetWithReference({ name: "产品", kind: "product" }, image, options);
  const directory = join(options.mediaRoot, "digital-assets", asset.id);
  const savedCopy = join(directory, asset.references[0].fileName);
  const original = join(options.root, "original.png");
  await writeFile(original, "keep");
  await rm(savedCopy);
  await symlink(original, savedCopy);

  await assert.rejects(deleteDigitalAsset(asset.id, { ...options, expectedRevision: asset.revision }), /常规文件/);
  assert.equal(await readFile(original, "utf8"), "keep");
  assert.equal((await getDigitalAssetById(asset.id, options.storagePath))?.id, asset.id);
});
