import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applySourceAssetFolderMigration,
  planSourceAssetFolderMigration,
  verifySourceAssetFolderMigration,
} from "./source-asset-folder-migration";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "yingzao-source-folders-"));
  const options = {
    storagePath: path.join(root, "data", "source-assets.json"),
    mediaRoot: path.join(root, "data", "media"),
    taskRoot: path.join(root, ".runtime", "asset-tasks"),
  };
  await mkdir(path.dirname(options.storagePath), { recursive: true });
  await writeFile(options.storagePath, `${JSON.stringify({ assets: [
    { id: "image-a", promptId: "prompt-a", localFileName: "image-a.jpg", status: "ready" },
    { id: "video-b", localFileName: "video-b.mp4", status: "ready" },
    { id: "image-c", promptId: "prompt-c", localFileName: "image-c.png", status: "ready" },
    { id: "missing-d", promptId: "prompt-d", localFileName: "missing-d.jpg", status: "ready" },
  ] }, null, 2)}\n`);
  await mkdir(path.join(options.mediaRoot, "source-assets", "image-a"), { recursive: true });
  await mkdir(path.join(options.mediaRoot, "source-assets", "video-b"), { recursive: true });
  await mkdir(path.join(options.mediaRoot, "source-assets", "image-c"), { recursive: true });
  await mkdir(path.join(options.mediaRoot, "source-assets", "prompt-c"), { recursive: true });
  await writeFile(path.join(options.mediaRoot, "source-assets", "image-a", "image-a.jpg"), "linked-image");
  await writeFile(path.join(options.mediaRoot, "source-assets", "video-b", "video-b.mp4"), "unlinked-video");
  await writeFile(path.join(options.mediaRoot, "source-assets", "image-c", "image-c.png"), "already-there");
  await writeFile(path.join(options.mediaRoot, "source-assets", "prompt-c", "image-c.png"), "already-there");
  return { root, options };
}

test("migration plans prompt and inbox targets, applies idempotently, and verifies checksums", async () => {
  const { root, options } = await fixture();
  try {
    const plan = await planSourceAssetFolderMigration(options);
    assert.deepEqual(plan.entries.map((entry) => [entry.assetId, entry.destination, entry.disposition]), [
      ["image-a", "source-assets/prompt-a/image-a.jpg", "copy"],
      ["video-b", "source-assets/_inbox/video-b.mp4", "copy"],
      ["image-c", "source-assets/prompt-c/image-c.png", "existing"],
    ]);
    assert.deepEqual(plan.missing, [{ assetId: "missing-d", localFileName: "missing-d.jpg", status: "ready" }]);

    const first = await applySourceAssetFolderMigration(options, { runId: "run-1" });
    assert.equal(first.summary.copied, 2);
    assert.equal(first.summary.existing, 1);
    assert.equal(await readFile(path.join(options.mediaRoot, "source-assets", "prompt-a", "image-a.jpg"), "utf8"), "linked-image");
    assert.equal(await readFile(path.join(options.mediaRoot, "source-assets", "_inbox", "video-b.mp4"), "utf8"), "unlinked-video");
    assert.equal(JSON.parse(await readFile(path.join(root, ".runtime", "source-asset-folder-migrations", "run-1", "manifest.json"), "utf8")).runId, "run-1");

    const verification = await verifySourceAssetFolderMigration(options, "run-1");
    assert.equal(verification.ok, true);
    assert.deepEqual(verification.errors, []);

    const second = await applySourceAssetFolderMigration(options, { runId: "run-2" });
    assert.equal(second.summary.copied, 0);
    assert.equal(second.summary.existing, 3);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("migration rejects a canonical target whose bytes differ from the legacy source", async () => {
  const { root, options } = await fixture();
  try {
    await mkdir(path.join(options.mediaRoot, "source-assets", "prompt-a"), { recursive: true });
    await writeFile(path.join(options.mediaRoot, "source-assets", "prompt-a", "image-a.jpg"), "different");
    await assert.rejects(planSourceAssetFolderMigration(options), /内容冲突.*image-a/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("verification rejects a manifest destination outside the media storage namespace", async () => {
  const { root, options } = await fixture();
  try {
    await applySourceAssetFolderMigration(options, { runId: "run-tampered" });
    const manifestPath = path.join(root, ".runtime", "source-asset-folder-migrations", "run-tampered", "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.entries[0].destination = "../outside.jpg";
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    await assert.rejects(verifySourceAssetFolderMigration(options, "run-tampered"), /媒体存储键/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
