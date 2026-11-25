import assert from "node:assert/strict";
import { access, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPrompt, getPrompt } from "./prompts";
import { createUploadedPromptResult, PromptResultUploadError, validatePromptResultImage } from "./prompt-result-upload";

const validInput = {
  title: "上传结果测试",
  category: "测试",
  tags: [],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: {},
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [] } },
  positive: "portrait",
  negative: "",
  source: "",
  note: "",
  example: { kind: "gradient" as const, theme: "ember", caption: "测试" },
  results: [],
  projectIds: [],
};

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-prompt-result-upload-"));
  return { root, promptStoragePath: join(root, "prompts.json"), mediaRoot: join(root, "media") };
}

test("validatePromptResultImage accepts supported images and rejects invalid payloads", () => {
  assert.deepEqual(validatePromptResultImage({ name: "photo.jpeg", type: "image/jpeg", size: 8 }), { extension: "jpg", mimeType: "image/jpeg" });
  assert.throws(() => validatePromptResultImage({ name: "vector.svg", type: "image/svg+xml", size: 8 }), /仅支持/);
  assert.throws(() => validatePromptResultImage({ name: "empty.png", type: "image/png", size: 0 }), /不能为空/);
  assert.throws(() => validatePromptResultImage({ name: "large.png", type: "image/png", size: 20 * 1024 * 1024 + 1 }), /20 MB/);
});

test("createUploadedPromptResult publishes a prompt-owned formal result with user provenance", async () => {
  const { root, promptStoragePath, mediaRoot } = await fixture();
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  try {
    const prompt = await createPrompt(validInput, promptStoragePath);
    const result = await createUploadedPromptResult(prompt.id, {
      name: "portrait final.png",
      type: "image/png",
      bytes,
    }, {
      promptStoragePath,
      mediaRoot,
      resultIdFactory: () => "result-upload",
      now: () => "2026-08-12T10:00:00.000Z",
    });

    assert.deepEqual(result, {
      id: "result-upload",
      kind: "image",
      file: { fileName: "result-upload.png", mimeType: "image/png", byteSize: 8 },
      provenance: { type: "user-upload", originalFileName: "portrait final.png" },
      createdAt: "2026-08-12T10:00:00.000Z",
    });
    assert.deepEqual(
      await readFile(join(mediaRoot, "generated", "prompts", prompt.id, "result-upload.png")),
      Buffer.from(bytes),
    );
    assert.equal((await getPrompt(prompt.id, promptStoragePath))?.results.at(-1)?.id, "result-upload");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("createUploadedPromptResult rejects a missing prompt before publishing a file", async () => {
  const { root, promptStoragePath, mediaRoot } = await fixture();
  try {
    await assert.rejects(
      createUploadedPromptResult("missing", { name: "photo.png", type: "image/png", bytes: new Uint8Array([1]) }, { promptStoragePath, mediaRoot }),
      (error) => error instanceof PromptResultUploadError && error.code === "prompt-not-found",
    );
    await assert.rejects(access(join(mediaRoot, "generated", "prompts", "missing")), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("createUploadedPromptResult removes the published file when prompt persistence fails", async () => {
  const { root, promptStoragePath, mediaRoot } = await fixture();
  try {
    const prompt = await createPrompt(validInput, promptStoragePath);
    await assert.rejects(
      createUploadedPromptResult(prompt.id, { name: "photo.webp", type: "image/webp", bytes: new Uint8Array([1, 2, 3]) }, {
        promptStoragePath,
        mediaRoot,
        resultIdFactory: () => "result-rollback",
        appendResult: async () => { throw new Error("index write failed"); },
      }),
      /index write failed/,
    );

    const resultDirectory = join(mediaRoot, "generated", "prompts", prompt.id);
    assert.deepEqual(await readdir(resultDirectory).catch(() => []), []);
    assert.equal((await getPrompt(prompt.id, promptStoragePath))?.results.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("createUploadedPromptResult removes a partial pending file when its write fails", async () => {
  const { root, promptStoragePath, mediaRoot } = await fixture();
  try {
    const prompt = await createPrompt(validInput, promptStoragePath);
    await assert.rejects(
      createUploadedPromptResult(prompt.id, { name: "photo.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]) }, {
        promptStoragePath,
        mediaRoot,
        resultIdFactory: () => "result-partial",
        writePending: async (path, bytes) => {
          const { writeFile } = await import("node:fs/promises");
          await writeFile(path, bytes.subarray(0, 1));
          throw new Error("disk write failed");
        },
      }),
      /disk write failed/,
    );

    const resultDirectory = join(mediaRoot, "generated", "prompts", prompt.id);
    assert.deepEqual(await readdir(resultDirectory).catch(() => []), []);
    assert.equal((await getPrompt(prompt.id, promptStoragePath))?.results.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
