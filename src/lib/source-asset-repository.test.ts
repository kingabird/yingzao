import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import test, { type TestContext } from "node:test";
import { assetFilePath, createPromptImageAsset, deleteAsset, deleteAssetsForPrompt, getAsset, legacyAssetFilePath, listAssetsForPrompt, updateAsset } from "./assets";

const image = { name: "reference.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) };
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-source-repository-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return { root, storagePath: join(root, "assets.json"), mediaRoot: join(root, "media"), taskRoot: join(root, "tasks") };
}
async function blockCommit(storagePath: string) {
  await rm(`${storagePath}.backups`, { recursive: true, force: true });
  await writeFile(`${storagePath}.backups`, "blocked backup directory");
}

test("source assets read legacy bytes unchanged and back them up on the first write", async t => {
  const options = await fixture(t);
  const asset = await createPromptImageAsset("prompt", image, options);
  const legacy = JSON.stringify({ assets: [asset] });
  await writeFile(options.storagePath, legacy);
  assert.equal((await getAsset(asset.id, options))?.id, asset.id);
  assert.equal(await readFile(options.storagePath, "utf8"), legacy);
  await updateAsset(asset.id, { width: 200 }, options);
  const saved = JSON.parse(await readFile(options.storagePath, "utf8"));
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.revision, 1);
  const backups = await readdir(`${options.storagePath}.backups`);
  assert.equal(await readFile(join(`${options.storagePath}.backups`, backups[0]), "utf8"), legacy);
  await writeFile(options.storagePath, "broken JSON");
  assert.equal((await getAsset(asset.id, options))?.width, asset.width);
  assert.ok((await readdir(options.root)).some(name => name.includes(".corrupt-")));
});

test("source asset reads initialize a missing store", async t => {
  const options = await fixture(t);
  assert.deepEqual(await listAssetsForPrompt("prompt", options), []);
  assert.deepEqual(JSON.parse(await readFile(options.storagePath, "utf8")).assets, []);
});

for (const batch of [false, true]) {
  test(`failed index commits restore ${batch ? "all prompt assets" : "the deleted asset"}, legacy copies and task files`, async t => {
    const options = await fixture(t);
    const first = await createPromptImageAsset("prompt", image, options);
    const sibling = await createPromptImageAsset("prompt", image, options);
    const legacy = legacyAssetFilePath(first, options);
    const task = join(options.taskRoot, first.id, "download.part");
    for (const file of [legacy, task]) { await mkdir(dirname(file), { recursive: true }); await writeFile(file, "original"); }
    const before = await readFile(options.storagePath, "utf8");
    await blockCommit(options.storagePath);
    await assert.rejects(batch ? deleteAssetsForPrompt("prompt", options) : deleteAsset(first.id, options));
    assert.equal(await readFile(options.storagePath, "utf8"), before);
    for (const asset of [first, sibling]) assert.deepEqual([...await readFile(assetFilePath(asset, options))], [...image.bytes]);
    for (const file of [legacy, task]) assert.equal(await readFile(file, "utf8"), "original");
    assert.equal((await readdir(dirname(assetFilePath(first, options)))).length, 2);
    await rm(`${options.storagePath}.backups`);
    if (batch) assert.equal(await deleteAssetsForPrompt("prompt", options), 2);
    else { assert.equal(await deleteAsset(first.id, options), true); assert.ok(await getAsset(sibling.id, options)); }
    for (const file of [legacy, task, assetFilePath(first, options)]) await assert.rejects(readFile(file), { code: "ENOENT" });
  });
}

test("source asset uploads and moves roll back when the index cannot commit", async t => {
  const options = await fixture(t);
  const asset = await createPromptImageAsset("prompt", image, options);
  const file = assetFilePath(asset, options);
  const before = await readFile(options.storagePath, "utf8");
  await blockCommit(options.storagePath);
  await assert.rejects(createPromptImageAsset("prompt", image, options));
  await assert.rejects(updateAsset(asset.id, { promptId: "other" }, options));
  assert.equal(await readFile(options.storagePath, "utf8"), before);
  assert.deepEqual([...await readFile(file)], [...image.bytes]);
  assert.deepEqual(await readdir(dirname(file)), [asset.localFileName]);
});

test("source asset writes from independent processes preserve every record", async t => {
  const options = await fixture(t);
  const code = `import { createAssetJob } from './src/lib/assets.ts';
    for (let i = 0; i < 4; i++) await createAssetJob(process.argv[2] + i,
      {kind:'image',sourceUrl:'https://example.com/image.png'}, 'prompt', {storagePath:process.argv[1]});`;
  await Promise.all([0, 1, 2].map(index => promisify(execFile)(process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", code, options.storagePath, `${index}-`], { cwd: process.cwd() })));
  assert.equal((await listAssetsForPrompt("prompt", options)).length, 12);
});
