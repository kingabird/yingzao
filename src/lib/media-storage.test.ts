import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import {
  createMediaStorageKey,
  createVideoProjectMediaStorageKey,
  mediaFileName,
  mediaRootPath,
  resolveMediaStorageKey,
} from "./media-storage";

test("resolves canonical media keys inside an isolated media root", () => {
  const root = path.resolve("/tmp/yingzao-media-root");
  const key = createMediaStorageKey("generated/prompts", "prompt-1", "result.png");

  assert.equal(key, "generated/prompts/prompt-1/result.png");
  assert.equal(resolveMediaStorageKey(key, root), path.join(root, "generated", "prompts", "prompt-1", "result.png"));
  assert.equal(mediaFileName(key), "result.png");
});

test("stores video project media beneath its project and version", () => {
  const root = path.resolve("/tmp/yingzao-media-root");
  const key = createVideoProjectMediaStorageKey("project-1", "version-b", "frames", "frame.png");

  assert.equal(key, "video-projects/project-1/version-b/frames/frame.png");
  assert.equal(resolveMediaStorageKey(key, root), path.join(root, "video-projects", "project-1", "version-b", "frames", "frame.png"));
  assert.equal(mediaFileName(key), "frame.png");
  assert.throws(() => resolveMediaStorageKey("video-projects/project-1/version-b/unknown/frame.png", root), /媒体存储键无效/);
});

test("rejects traversal, nested components, and unsupported namespaces", () => {
  assert.throws(() => createMediaStorageKey("generated/prompts", "../other", "result.png"), /媒体所有者编号无效/);
  assert.throws(() => createMediaStorageKey("generated/prompts", "prompt-1", "nested/result.png"), /媒体文件名无效/);
  assert.throws(() => resolveMediaStorageKey("generated/unknown/id/file.png", "/tmp/media"), /媒体存储键无效/);
  assert.throws(() => resolveMediaStorageKey("generated/prompts/../other/file.png", "/tmp/media"), /媒体存储键无效/);
});

test("uses an explicit media root override", () => {
  const previous = process.env.YINGZAO_MEDIA_PATH;
  process.env.YINGZAO_MEDIA_PATH = "/tmp/yingzao-explicit-media";
  try {
    assert.equal(mediaRootPath(), path.resolve("/tmp/yingzao-explicit-media"));
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_MEDIA_PATH;
    else process.env.YINGZAO_MEDIA_PATH = previous;
  }
});
