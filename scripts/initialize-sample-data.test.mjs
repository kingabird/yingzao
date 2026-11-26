import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { initializeSampleData } from "./initialize-sample-data.mjs";

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-sample-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bundle = join(root, "examples", "default-data");
  const files = { "prompts.json": '{"prompts":[]}', "media/example.png": "example-bytes" };
  const entries = [];
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(bundle, "data", path)), { recursive: true });
    await writeFile(join(bundle, "data", path), text);
    entries.push({ path, byteSize: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") });
  }
  await writeFile(join(bundle, "manifest.json"), JSON.stringify({ format: 1, files: entries }));
  return { root, env: {}, bundle, files };
}

test("first start installs complete data; edits and deletions survive restart", async t => {
  const options = await setup(t);
  assert.equal(await initializeSampleData(options), "initialized");
  for (const [path, text] of Object.entries(options.files)) assert.equal(await readFile(join(options.root, "data", path), "utf8"), text);
  await writeFile(join(options.root, "data", "prompts.json"), "user changes");
  await rm(join(options.root, "data", "media", "example.png"));
  assert.equal(await initializeSampleData(options), "existing-data");
  assert.equal(await readFile(join(options.root, "data", "prompts.json"), "utf8"), "user changes");
  await assert.rejects(readFile(join(options.root, "data", "media", "example.png")), { code: "ENOENT" });
});

test("existing empty data, existing files and data symlinks are untouched", async t => {
  const options = await setup(t);
  const data = join(options.root, "data");
  await mkdir(data);
  assert.equal(await initializeSampleData(options), "existing-data");
  assert.deepEqual(await readdir(data), []);
  await writeFile(join(data, "private.json"), "private");
  assert.equal(await initializeSampleData(options), "existing-data");
  assert.deepEqual(await readdir(data), ["private.json"]);
  await rm(data, { recursive: true });
  await symlink(join(options.root, "missing-private-data"), data);
  assert.equal(await initializeSampleData(options), "existing-data");
  await assert.rejects(readFile(join(options.root, "missing-private-data")), { code: "ENOENT" });
});

test("opt-out and custom storage paths skip initialization", async t => {
  const options = await setup(t);
  assert.equal(await initializeSampleData({ ...options, env: { YINGZAO_SAMPLE_DATA: "0" } }), "disabled");
  for (const key of ["YINGZAO_PROMPTS_PATH", "YINGZAO_MEDIA_PATH", "YINGZAO_ARTICLES_PATH"]) {
    assert.equal(await initializeSampleData({ ...options, env: { [key]: "/custom/storage" } }), "custom-storage");
  }
  await assert.rejects(readdir(join(options.root, "data")), { code: "ENOENT" });
  assert.equal(await initializeSampleData({ ...options, env: { YINGZAO_MEDIA_PATH: "" } }), "initialized");
});

test("corruption exposes no partial data and a repaired bundle can be retried", async t => {
  const options = await setup(t);
  const image = join(options.bundle, "data", "media", "example.png");
  await writeFile(image, "corrupt");
  await assert.rejects(initializeSampleData(options), /校验失败/);
  await assert.rejects(readdir(join(options.root, "data")), { code: "ENOENT" });
  assert.deepEqual(await readdir(join(options.root, ".runtime")), []);
  await writeFile(image, options.files["media/example.png"]);
  assert.equal(await initializeSampleData(options), "initialized");
});

test("concurrent starts publish one complete library", async t => {
  const options = await setup(t);
  const results = await Promise.all(Array.from({ length: 4 }, () => initializeSampleData(options)));
  assert.equal(results.filter(result => result === "initialized").length, 1);
  assert.equal(results.filter(result => result === "existing-data").length, 3);
  for (const [path, text] of Object.entries(options.files)) assert.equal(await readFile(join(options.root, "data", path), "utf8"), text);
  assert.deepEqual(await readdir(join(options.root, ".runtime")), []);
});

test("bundle paths cannot escape the staging directory", async t => {
  const options = await setup(t);
  await writeFile(join(options.bundle, "manifest.json"), JSON.stringify({ format: 1, files: [{ path: "../outside" }] }));
  await assert.rejects(initializeSampleData(options), /路径无效/);
  await assert.rejects(readdir(join(options.root, "data")), { code: "ENOENT" });
});
