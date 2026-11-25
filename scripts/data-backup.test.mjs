import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createBackup, restoreBackup, verifyBackup } from "./data-backup.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-backup-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "source");
  const destination = join(root, "snapshot");
  await mkdir(join(source, "media"), { recursive: true });
  await writeFile(join(source, "prompts.json"), '{"prompts":[]}');
  await writeFile(join(source, "media", "image.png"), new Uint8Array([1, 2, 3]));
  return { root, source, destination };
}

test("snapshot and isolated restore verify every file without overwriting an existing destination", async t => {
  const f = await fixture(t);
  await mkdir(join(f.source, "prompts.json.backups"));
  await writeFile(join(f.source, "prompts.json.backups", "old.json"), "invalid old backup");
  await writeFile(join(f.source, "upload.pending"), "temporary");
  const created = await createBackup(f);
  assert.equal(created.files, 2);
  assert.equal((await verifyBackup({ snapshot: f.destination })).files, 2);
  const restored = join(f.root, "restored");
  await restoreBackup({ snapshot: f.destination, destination: restored });
  assert.equal((await verifyBackup({ snapshot: f.destination, target: restored })).files, 2);
  assert.deepEqual([...await readFile(join(restored, "media", "image.png"))], [1, 2, 3]);
  await assert.rejects(restoreBackup({ snapshot: f.destination, destination: f.source }), { code: "EEXIST" });
  await assert.rejects(createBackup(f), { code: "EEXIST" });
  assert.equal(await readFile(join(f.source, "prompts.json"), "utf8"), '{"prompts":[]}');
});

test("hash changes, missing files and manifest traversal prevent verification or restore", async t => {
  const f = await fixture(t);
  await createBackup(f);
  const image = join(f.destination, "data", "media", "image.png");
  await writeFile(image, new Uint8Array([3, 2, 1]));
  await assert.rejects(verifyBackup({ snapshot: f.destination }), /校验失败/);
  await assert.rejects(restoreBackup({ snapshot: f.destination, destination: join(f.root, "bad-restore") }), /校验失败/);
  await rm(image);
  await assert.rejects(verifyBackup({ snapshot: f.destination }), /文件列表/);
  const manifest = join(f.destination, "manifest.json");
  const raw = JSON.parse(await readFile(manifest, "utf8"));
  raw.files[0].path = "../outside";
  await writeFile(manifest, JSON.stringify(raw));
  await assert.rejects(verifyBackup({ snapshot: f.destination }), /无效.*路径/);
});

test("rejects source-internal backups, active writers and symbolic links", async t => {
  const f = await fixture(t);
  await assert.rejects(createBackup({ source: f.source, destination: join(f.source, "backup") }), /源数据目录之外/);
  await writeFile(join(f.source, "prompts.json.lock"), "busy");
  await assert.rejects(createBackup(f), /正在写入/);
  await rm(join(f.source, "prompts.json.lock"));
  await symlink(join(f.source, "prompts.json"), join(f.source, "link.json"));
  await assert.rejects(createBackup({ ...f, destination: join(f.root, "second") }), /符号链接/);
});
