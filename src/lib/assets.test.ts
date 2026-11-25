import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  assetDestinationFilePath,
  assetFilePath,
  createAssetJob,
  createPromptImageAsset,
  deleteAsset,
  deleteAssetsForPrompt,
  getAsset,
  linkCaptureAssetsToPrompt,
  legacyAssetFilePath,
  unlinkAssetsFromPrompt,
  listAssetsForCapture,
  listAssetsForPrompt,
  listPromptPreviewAssets,
  publishAssetDownload,
  updateAsset,
  validateMediaDescriptor,
} from "./assets";

const imageDescriptor = {
  kind: "image" as const,
  sourceUrl: "https://cdn.example/scene.jpg",
  sourcePageUrl: "https://source.example/post",
  width: 1600,
  height: 900,
};

async function fixture() {
  return mkdtemp(path.join(os.tmpdir(), "yingzao-assets-"));
}

test("media descriptor accepts image direct video and HLS variants", () => {
  assert.equal(validateMediaDescriptor(imageDescriptor).kind, "image");
  assert.equal(validateMediaDescriptor({ ...imageDescriptor, kind: "video", transport: "direct", sourceUrl: "https://cdn.example/a.mp4" }).transport, "direct");
  assert.equal(validateMediaDescriptor({ ...imageDescriptor, kind: "video", transport: "hls", sourceUrl: "https://cdn.example/a.m3u8" }).transport, "hls");
  assert.equal(validateMediaDescriptor({ ...imageDescriptor, kind: "video", transport: "hls", sourceUrl: "https://cdn.example/a.m3u8", audioSourceUrl: "https://cdn.example/audio.m3u8" }).audioSourceUrl, "https://cdn.example/audio.m3u8");
  assert.equal(validateMediaDescriptor({ ...imageDescriptor, kind: "video", transport: "direct", sourceUrl: "https://cdn.example/video.mp4", audioSourceUrl: "https://cdn.example/audio.m4a" }).audioSourceUrl, "https://cdn.example/audio.m4a");
  assert.equal(validateMediaDescriptor(imageDescriptor).audioSourceUrl, "");
  assert.throws(() => validateMediaDescriptor({ ...imageDescriptor, sourceUrl: "file:///tmp/a" }), /HTTP/);
  assert.throws(() => validateMediaDescriptor({ ...imageDescriptor, width: -1 }), /尺寸/);
  assert.throws(() => validateMediaDescriptor({
    ...imageDescriptor,
    kind: "video",
    transport: "direct",
    sourceUrl: "https://video.twimg.com/amplify_video/42/aud/mp4a/0/0/32000/audio-init.mp4",
  }), /初始化片段/);
});

test("HLS duplicate identity includes the selected audio track", async () => {
  const root = await fixture();
  const descriptor = { ...imageDescriptor, kind: "video" as const, transport: "hls" as const, sourceUrl: "https://cdn.example/a.m3u8" };
  try {
    const first = await createAssetJob("capture-1", { ...descriptor, audioSourceUrl: "https://cdn.example/audio-low.m3u8" }, undefined, root);
    const second = await createAssetJob("capture-1", { ...descriptor, audioSourceUrl: "https://cdn.example/audio-high.m3u8" }, undefined, root);
    assert.notEqual(first.asset.id, second.asset.id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("asset store initializes, reuses a duplicate, and persists state", async () => {
  const root = await fixture();
  try {
    const first = await createAssetJob("capture-1", imageDescriptor, undefined, root);
    const second = await createAssetJob("capture-1", imageDescriptor, undefined, root);
    assert.equal(second.asset.id, first.asset.id);
    assert.equal(second.reused, true);
    const ready = await updateAsset(first.asset.id, { status: "ready", localFileName: `${first.asset.id}.jpg`, byteSize: 12 }, root);
    assert.equal(ready?.status, "ready");
    assert.equal((await getAsset(first.asset.id, root))?.byteSize, 12);
    assert.equal((await listAssetsForCapture("capture-1", root)).length, 1);
    assert.deepEqual(JSON.parse(await readFile(path.join(root, "source-assets.json"), "utf8")).assets[0].status, "ready");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("manual prompt image upload stores a ready image linked directly to its prompt", async () => {
  const root = await fixture();
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  try {
    const asset = await createPromptImageAsset("prompt-1", { name: "reference.png", type: "image/png", bytes }, root);

    assert.equal(asset.promptId, "prompt-1");
    assert.equal(asset.captureId, "manual:prompt-1");
    assert.equal(asset.status, "ready");
    assert.equal(asset.mimeType, "image/png");
    assert.deepEqual(await readFile(path.join(root, "media", "source-assets", "prompt-1", asset.localFileName)), Buffer.from(bytes));
    assert.equal((await listAssetsForPrompt("prompt-1", root))[0]?.id, asset.id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("source asset paths use prompt folders, inbox, and a legacy read fallback", async () => {
  const root = await fixture();
  const linked = { id: "asset-a", promptId: "prompt-a", localFileName: "asset-a.png" };
  const unlinked = { id: "asset-b", localFileName: "asset-b.mp4" };
  try {
    assert.equal(assetDestinationFilePath(linked, root), path.join(root, "media", "source-assets", "prompt-a", "asset-a.png"));
    assert.equal(assetDestinationFilePath(unlinked, root), path.join(root, "media", "source-assets", "_inbox", "asset-b.mp4"));
    assert.equal(legacyAssetFilePath(linked, root), path.join(root, "media", "source-assets", "asset-a", "asset-a.png"));

    await mkdir(path.dirname(legacyAssetFilePath(linked, root)), { recursive: true });
    await writeFile(legacyAssetFilePath(linked, root), "legacy");
    assert.equal(assetFilePath(linked, root), legacyAssetFilePath(linked, root));

    await mkdir(path.dirname(assetDestinationFilePath(linked, root)), { recursive: true });
    await writeFile(assetDestinationFilePath(linked, root), "canonical");
    assert.equal(assetFilePath(linked, root), assetDestinationFilePath(linked, root));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("manual prompt image upload rejects unsupported or oversized files", async () => {
  const root = await fixture();
  try {
    await assert.rejects(createPromptImageAsset("prompt-1", { name: "reference.svg", type: "image/svg+xml", bytes: new Uint8Array([1]) }, root), /仅支持/);
    await assert.rejects(createPromptImageAsset("prompt-1", { name: "empty.png", type: "image/png", bytes: new Uint8Array() }, root), /不能为空/);
    await assert.rejects(createPromptImageAsset("prompt-1", { name: "large.png", type: "image/png", bytes: new Uint8Array(20 * 1024 * 1024 + 1) }, root), /20 MB/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("linking and reassigning a capture moves its image and video into the prompt folder", async () => {
  const root = await fixture();
  try {
    const image = (await createAssetJob("capture-1", imageDescriptor, undefined, root)).asset;
    const video = (await createAssetJob("capture-1", { ...imageDescriptor, kind: "video", transport: "direct", sourceUrl: "https://cdn.example/clip.mp4" }, undefined, root)).asset;
    const imageName = `${image.id}.jpg`;
    const videoName = `${video.id}.mp4`;
    await mkdir(path.join(root, "media", "source-assets", "_inbox"), { recursive: true });
    await writeFile(path.join(root, "media", "source-assets", "_inbox", imageName), "image");
    await writeFile(path.join(root, "media", "source-assets", "_inbox", videoName), "video");
    await updateAsset(image.id, { status: "ready", localFileName: imageName }, root);
    await updateAsset(video.id, { status: "ready", localFileName: videoName }, root);

    assert.equal(await linkCaptureAssetsToPrompt("capture-1", "prompt-1", root), 2);
    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-1", imageName), "utf8"), "image");
    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-1", videoName), "utf8"), "video");
    await assert.rejects(readFile(path.join(root, "media", "source-assets", "_inbox", imageName)), /ENOENT/);

    assert.equal(await linkCaptureAssetsToPrompt("capture-1", "prompt-2", root), 2);
    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-2", imageName), "utf8"), "image");
    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-2", videoName), "utf8"), "video");
    assert.equal((await listAssetsForPrompt("prompt-2", root)).length, 2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("download publication uses the latest prompt association", async () => {
  const root = await fixture();
  try {
    const asset = (await createAssetJob("capture-1", imageDescriptor, undefined, root)).asset;
    const localFileName = `${asset.id}.jpg`;
    await mkdir(path.join(root, "tasks", asset.id), { recursive: true });
    await writeFile(path.join(root, "tasks", asset.id, localFileName), "downloaded");
    await linkCaptureAssetsToPrompt("capture-1", "prompt-after-download-started", root);

    await publishAssetDownload(asset.id, localFileName, { mimeType: "image/jpeg", byteSize: 10 }, root);

    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-after-download-started", localFileName), "utf8"), "downloaded");
    await assert.rejects(readFile(path.join(root, "media", "source-assets", "_inbox", localFileName)), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("unlinkAssetsFromPrompt moves local assets to inbox while removing their prompt link", async () => {
  const root = await fixture();
  try {
    const { asset } = await createAssetJob("capture-1", imageDescriptor, "prompt-1", root);
    const localFileName = `${asset.id}.jpg`;
    await mkdir(path.join(root, "media", "source-assets", "prompt-1"), { recursive: true });
    await writeFile(path.join(root, "media", "source-assets", "prompt-1", localFileName), "image");
    await updateAsset(asset.id, { status: "ready", localFileName }, root);

    assert.equal(await unlinkAssetsFromPrompt("prompt-1", root), 1);
    assert.equal((await getAsset(asset.id, root))?.promptId, undefined);
    assert.equal(await readFile(path.join(root, "media", "source-assets", "_inbox", localFileName), "utf8"), "image");
    await assert.rejects(readFile(path.join(root, "media", "source-assets", "prompt-1", localFileName)), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("deleting one asset preserves siblings in the same prompt folder", async () => {
  const root = await fixture();
  try {
    const first = (await createAssetJob("capture-1", imageDescriptor, "prompt-1", root)).asset;
    const second = (await createAssetJob("capture-2", { ...imageDescriptor, sourceUrl: "https://cdn.example/second.jpg" }, "prompt-1", root)).asset;
    const firstName = `${first.id}.jpg`;
    const secondName = `${second.id}.jpg`;
    await mkdir(path.join(root, "media", "source-assets", "prompt-1"), { recursive: true });
    await writeFile(path.join(root, "media", "source-assets", "prompt-1", firstName), "first");
    await writeFile(path.join(root, "media", "source-assets", "prompt-1", secondName), "second");
    await updateAsset(first.id, { status: "ready", localFileName: firstName }, root);
    await updateAsset(second.id, { status: "ready", localFileName: secondName }, root);

    assert.equal(await deleteAsset(first.id, root), true);
    assert.equal(await readFile(path.join(root, "media", "source-assets", "prompt-1", secondName), "utf8"), "second");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("deleteAssetsForPrompt removes only that prompt's local image and video assets", async () => {
  const root = await fixture();
  try {
    const first = await createAssetJob("capture-1", imageDescriptor, "prompt-1", root);
    const second = await createAssetJob("capture-2", { ...imageDescriptor, sourceUrl: "https://cdn.example/other.jpg" }, "prompt-2", root);
    const video = await createAssetJob("capture-1", { ...imageDescriptor, kind: "video", transport: "direct", sourceUrl: "https://cdn.example/clip.mp4" }, "prompt-1", root);
    await mkdir(path.join(root, "media", "source-assets", first.asset.id), { recursive: true });
    await mkdir(path.join(root, "media", "source-assets", video.asset.id), { recursive: true });
    await writeFile(path.join(root, "media", "source-assets", first.asset.id, `${first.asset.id}.jpg`), "image");
    await writeFile(path.join(root, "media", "source-assets", video.asset.id, `${video.asset.id}.mp4`), "video");
    await updateAsset(first.asset.id, { status: "ready", localFileName: `${first.asset.id}.jpg` }, root);
    await updateAsset(video.asset.id, { status: "ready", localFileName: `${video.asset.id}.mp4` }, root);

    assert.equal(await deleteAssetsForPrompt("prompt-1", root), 2);
    assert.equal(await getAsset(first.asset.id, root), undefined);
    assert.equal((await getAsset(second.asset.id, root))?.promptId, "prompt-2");
    assert.equal(await getAsset(video.asset.id, root), undefined);
    await assert.rejects(readFile(path.join(root, "media", "source-assets", first.asset.id, `${first.asset.id}.jpg`), "utf8"), /ENOENT/);
    await assert.rejects(readFile(path.join(root, "media", "source-assets", video.asset.id, `${video.asset.id}.mp4`), "utf8"), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("asset updates reject paths outside the files directory", async () => {
  const root = await fixture();
  try {
    const { asset } = await createAssetJob("capture-1", imageDescriptor, undefined, root);
    await assert.rejects(updateAsset(asset.id, { localFileName: "../outside.jpg" }, root), /文件名/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("missing source assets remain traceable but never become prompt previews", async () => {
  const root = await fixture();
  try {
    const { asset } = await createAssetJob("capture-1", imageDescriptor, "prompt-1", root);
    const missing = await updateAsset(asset.id, {
      status: "missing",
      localFileName: `${asset.id}.jpg`,
      error: `迁移前源文件已缺失：${asset.id}.jpg`,
    }, root);

    assert.equal(missing?.status, "missing");
    assert.match(missing?.error || "", /迁移前源文件已缺失/);
    assert.deepEqual(await listPromptPreviewAssets(["prompt-1"], root), {});
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
