import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import type { Asset } from "@/lib/assets";
import { resolvePromptImageFile } from "@/lib/prompt-image-reveal";
import type { Prompt } from "@/lib/prompts";

const prompt = {
  id: "prompt-a",
  results: [
    { id: "local-image", kind: "image", file: { fileName: "local.png", mimeType: "image/png", byteSize: 12 }, createdAt: "2026-08-05T00:00:00.000Z" },
    { id: "remote-image", kind: "image", url: "https://example.com/image.png", createdAt: "2026-08-05T00:00:00.000Z" },
  ],
} as Prompt;

const sourceAsset = {
  id: "asset-a",
  promptId: "prompt-a",
  kind: "image",
  status: "ready",
  localFileName: "asset-a.png",
} as Asset;

test("resolves generated images only from the prompt's generated directory", () => {
  assert.equal(
    resolvePromptImageFile(prompt, { resultId: "local-image" }, undefined, { mediaRoot: "/tmp/media" }),
    join("/tmp/media", "generated", "prompts", "prompt-a", "local.png"),
  );
  assert.equal(resolvePromptImageFile(prompt, { resultId: "remote-image" }), undefined);
});

test("resolves only ready local image assets associated with the current prompt", () => {
  assert.equal(
    resolvePromptImageFile(prompt, { assetId: "asset-a" }, sourceAsset, { assetRoot: "/tmp/assets" }),
    join("/tmp/assets", "media", "source-assets", "prompt-a", "asset-a.png"),
  );
  assert.equal(resolvePromptImageFile(prompt, { assetId: "asset-a" }, { ...sourceAsset, promptId: "another-prompt" }), undefined);
  assert.equal(resolvePromptImageFile(prompt, { assetId: "asset-a" }, { ...sourceAsset, status: "failed" }), undefined);
});
