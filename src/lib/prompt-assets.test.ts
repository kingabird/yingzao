import assert from "node:assert/strict";
import test from "node:test";
import { defaultPromptPreviewMode, promptPreviewActionKeys, promptResultMediaUrl, promptResultSourceLabel, promptUploadCopy, promptUploadEndpoint, readySourceAssets, resolveSourceAsset } from "./prompt-assets";
import type { PromptResult } from "./prompts";

const assets = [
  { id: "failed", status: "failed", createdAt: "2026-08-01T00:00:00Z" },
  { id: "older", status: "ready", createdAt: "2026-08-01T01:00:00Z" },
  { id: "newer", status: "ready", createdAt: "2026-08-01T02:00:00Z" },
];

test("prompt source gallery contains ready assets newest first", () => {
  assert.deepEqual(readySourceAssets(assets).map((item) => item.id), ["newer", "older"]);
});

test("prompt preview prefers generated results and falls back to source examples", () => {
  assert.equal(defaultPromptPreviewMode(2, 3), "generated");
  assert.equal(defaultPromptPreviewMode(0, 3), "source");
  assert.equal(defaultPromptPreviewMode(0, 0), "generated");
});

test("source asset selection remains stable and falls back to newest", () => {
  const ready = readySourceAssets(assets);
  assert.equal(resolveSourceAsset(ready, "older")?.id, "older");
  assert.equal(resolveSourceAsset(ready, "missing")?.id, "newer");
});

test("generated local prompt results use the runtime media route", () => {
  const localResult: PromptResult = { id: "result-1", kind: "image", file: { fileName: "example.png", mimeType: "image/png", byteSize: 12 }, createdAt: "2026-08-12T10:00:00.000Z" };
  const remoteResult: PromptResult = { id: "result-2", kind: "image", url: "https://example.com/example.png", createdAt: "2026-08-12T10:00:00.000Z" };
  assert.equal(
    promptResultMediaUrl("prompt-1", localResult),
    "/api/prompts/prompt-1/results/result-1/file",
  );
  assert.equal(
    promptResultMediaUrl("prompt-1", remoteResult),
    "https://example.com/example.png",
  );
});

test("prompt result source labels use reliable provenance or execution metadata", () => {
  const base: PromptResult = {
    id: "result-1",
    kind: "image" as const,
    file: { fileName: "result-1.png", mimeType: "image/png", byteSize: 8 },
    createdAt: "2026-08-12T10:00:00.000Z",
  };

  assert.equal(promptResultSourceLabel({ ...base, provenance: { type: "user-upload", originalFileName: "portrait.png" } }), "用户上传");
  assert.equal(promptResultSourceLabel({ ...base, execution: { provider: "openai", model: "gpt-image-2" } }), "openai · gpt-image-2");
  assert.equal(promptResultSourceLabel({ ...base, provenance: { type: "model-generated" } }), "模型生成");
  assert.equal(promptResultSourceLabel(base), "来源未记录");
});

test("prompt upload copy and endpoint follow the selected preview tab", () => {
  assert.deepEqual(promptUploadCopy("generated"), {
    button: "上传结果",
    eyebrow: "FORMAL RESULT",
    title: "上传正式结果",
    description: "图片会保存为当前提示词的正式结果，并标记为用户上传。",
  });
  assert.deepEqual(promptUploadCopy("source"), {
    button: "上传参考图",
    eyebrow: "REFERENCE MATERIALS",
    title: "上传参考图片",
    description: "图片会保存为参考素材，并直接关联到当前提示词。",
  });
  assert.equal(promptUploadEndpoint("prompt-1", "generated"), "/api/prompts/prompt-1/results");
  assert.equal(promptUploadEndpoint("prompt-1", "source"), "/api/prompts/prompt-1/assets");
  assert.equal(promptUploadEndpoint("prompt / 1", "generated"), "/api/prompts/prompt%20%2F%201/results");
});

test("prompt preview action menu exposes only actions available for the active media", () => {
  assert.deepEqual(promptPreviewActionKeys({ canSaveAsDigitalAsset: true, canOpenFolder: true }), ["save-digital-asset", "open-folder", "upload"]);
  assert.deepEqual(promptPreviewActionKeys({ canSaveAsDigitalAsset: false, canOpenFolder: true }), ["open-folder", "upload"]);
  assert.deepEqual(promptPreviewActionKeys({ canSaveAsDigitalAsset: false, canOpenFolder: false }), ["upload"]);
});
