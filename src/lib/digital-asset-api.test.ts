import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DigitalAssetValidationError } from "./digital-assets";
import { parseDigitalAssetSource, resolveDigitalAssetSource, validateDigitalAssetImage } from "./digital-asset-api";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-digital-asset-api-"));
  const mediaRoot = join(root, "media");
  const promptStoragePath = join(root, "prompts.json");
  const projectStoragePath = join(root, "creative-projects.json");
  return { root, mediaRoot, promptStoragePath, projectStoragePath };
}

test("parses only controlled digital asset source descriptors", () => {
  assert.deepEqual(parseDigitalAssetSource({ type: "prompt-result", promptId: "prompt-1", resultId: "result-1" }), { type: "prompt-result", promptId: "prompt-1", resultId: "result-1" });
  assert.throws(() => parseDigitalAssetSource({ type: "file", path: "/tmp/private.png" }), /来源类型无效/);
  assert.throws(() => parseDigitalAssetSource({ type: "prompt-result", promptId: "../prompt", resultId: "result-1" }), /来源编号无效/);
});

test("validates supported image metadata and size", () => {
  assert.deepEqual(validateDigitalAssetImage({ name: "face.png", type: "image/png", size: 4 }), { extension: "png", mimeType: "image/png" });
  assert.throws(() => validateDigitalAssetImage({ name: "note.svg", type: "image/svg+xml", size: 4 }), /仅支持/);
  assert.throws(() => validateDigitalAssetImage({ name: "empty.png", type: "image/png", size: 0 }), /不能为空/);
  assert.throws(() => validateDigitalAssetImage({ name: "huge.png", type: "image/png", size: 21 * 1024 * 1024 }), /20 MB/);
});

test("resolves a saved prompt result only inside its generated directory", async () => {
  const { mediaRoot, promptStoragePath, projectStoragePath } = await fixture();
  const resultDirectory = join(mediaRoot, "generated", "prompts", "prompt-1");
  await mkdir(resultDirectory, { recursive: true });
  await writeFile(join(resultDirectory, "result.webp"), new Uint8Array([1, 2, 3]));
  await writeFile(promptStoragePath, `${JSON.stringify({ prompts: [{ id: "prompt-1", results: [{ id: "result-1", kind: "image", file: { fileName: "result.webp", mimeType: "image/webp", byteSize: 3 }, createdAt: "2026-08-07T10:00:00.000Z" }] }] })}\n`);
  await writeFile(projectStoragePath, `${JSON.stringify({ projects: [] })}\n`);

  const resolved = await resolveDigitalAssetSource({ type: "prompt-result", promptId: "prompt-1", resultId: "result-1" }, { mediaRoot, promptStoragePath, projectStoragePath });
  assert.equal(resolved.filePath, join(resultDirectory, "result.webp"));
  assert.equal(resolved.mimeType, "image/webp");
  assert.equal(resolved.source.type, "prompt-result");
});
