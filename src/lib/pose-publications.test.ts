import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addPoseVariant, createPoseAsset } from "./pose-assets";
import * as PosePublications from "./pose-publications";
import {
  authorizePosePublication,
  prepareDouyinPosePublication,
  prepareXiaohongshuPosePublication,
  updatePosePublicationState,
} from "./pose-publications";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-publications-"));
  return {
    root,
    poseStoragePath: join(root, "pose-assets.json"),
    publicationsStoragePath: join(root, "pose-publications.json"),
    mediaRoot: join(root, "media"),
  };
}

test("prepares an immutable Xiaohongshu pose snapshot from the selected visual version", async () => {
  const paths = await fixture();
  try {
    const pose = await createPoseAsset({ name: "托腮坐姿", summary: "双腿并拢，手掌托腮", tags: ["坐姿", "室内"] }, {
      storagePath: paths.poseStoragePath,
      idFactory: () => "pose-a",
      now: () => "2026-08-27T08:00:00.000Z",
    });
    const variant = await addPoseVariant(pose.id, {
      name: "neutral.png", type: "image/png", bytes: new Uint8Array([8, 6, 8]), label: "中性人体模型", role: "neutral",
    }, {
      storagePath: paths.poseStoragePath,
      mediaRoot: paths.mediaRoot,
      variantIdFactory: () => "variant-a",
      now: () => "2026-08-27T08:01:00.000Z",
    });

    const prepared = await prepareXiaohongshuPosePublication(pose.id, [variant.id], {
      ...paths,
      idFactory: () => "publication-a",
      tokenFactory: () => "secret-token",
      now: () => "2026-08-27T08:02:00.000Z",
    });

    assert.equal(prepared.publication.platform, "xiaohongshu");
    assert.equal(prepared.publication.payload.title, "托腮坐姿");
    assert.equal(prepared.publication.payload.text, "双腿并拢，手掌托腮\n\n#坐姿 #室内");
    assert.deepEqual(prepared.publication.payload.images.map((image) => image.id), [variant.id]);
    assert.deepEqual(
      [...await readFile(join(paths.mediaRoot, "generated", "pose-publications", "publication-a", "variant-a.png"))],
      [8, 6, 8],
    );
    assert.equal((await authorizePosePublication("publication-a", "secret-token", { ...paths, now: () => "2026-08-27T08:03:00.000Z" })).id, "publication-a");
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("keeps Xiaohongshu and Douyin snapshots independent and only accepts forward fill states", async () => {
  const paths = await fixture();
  try {
    const pose = await createPoseAsset({ name: "站姿", summary: "", tags: [] }, { storagePath: paths.poseStoragePath, idFactory: () => "pose-b" });
    const variant = await addPoseVariant(pose.id, {
      name: "original.jpg", type: "image/jpeg", bytes: new Uint8Array([1, 2, 3]), label: "原始参考", role: "original",
    }, { storagePath: paths.poseStoragePath, mediaRoot: paths.mediaRoot, variantIdFactory: () => "variant-b" });
    const ids = ["publication-xhs", "publication-douyin"];
    const options = { ...paths, idFactory: () => ids.shift() || "publication-extra", tokenFactory: () => "token" };
    const xiaohongshu = await prepareXiaohongshuPosePublication(pose.id, [variant.id], options);
    const douyin = await prepareDouyinPosePublication(pose.id, [variant.id], options);
    assert.equal(xiaohongshu.publication.id, "publication-xhs");
    assert.equal(douyin.publication.id, "publication-douyin");
    assert.equal((await updatePosePublicationState(douyin.publication.id, "opening", "", paths))?.state, "opening");
    assert.equal((await updatePosePublicationState(douyin.publication.id, "filling", "", paths))?.state, "filling");
    assert.equal((await updatePosePublicationState(douyin.publication.id, "awaiting-confirmation", "", paths))?.state, "awaiting-confirmation");
    await assert.rejects(
      updatePosePublicationState(douyin.publication.id, "prepared", "", paths),
      /不能从/,
    );
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});

test("pose publications do not expose WeChat preparation", () => {
  assert.equal("prepareWechatPosePublication" in PosePublications, false);
});

test("removes pose publication snapshots older than 72 hours without touching source media", async () => {
  const paths = await fixture();
  try {
    const pose = await createPoseAsset({ name: "保留测试", summary: "", tags: [] }, {
      storagePath: paths.poseStoragePath,
      idFactory: () => "pose-retention",
    });
    const variant = await addPoseVariant(pose.id, {
      name: "source.png", type: "image/png", bytes: new Uint8Array([7, 2, 7]), label: "原图", role: "original",
    }, {
      storagePath: paths.poseStoragePath,
      mediaRoot: paths.mediaRoot,
      variantIdFactory: () => "variant-retention",
    });
    const ids = ["publication-expired", "publication-boundary"];
    const options = {
      ...paths,
      idFactory: () => ids.shift() || "publication-extra",
      tokenFactory: () => "retention-token",
    };
    await prepareXiaohongshuPosePublication(pose.id, [variant.id], {
      ...options,
      now: () => "2026-08-31T23:59:59.999Z",
    });
    await prepareDouyinPosePublication(pose.id, [variant.id], {
      ...options,
      now: () => "2026-09-01T00:00:00.000Z",
    });

    const cleanup = Reflect.get(PosePublications, "cleanupExpiredPosePublications");
    assert.equal(typeof cleanup, "function");
    const result = await cleanup({ ...paths, now: () => "2026-09-04T00:00:00.000Z" });

    assert.deepEqual(result, { removed: 1 });
    assert.equal(await PosePublications.getPosePublication("publication-expired", paths.publicationsStoragePath), undefined);
    assert.equal((await PosePublications.getPosePublication("publication-boundary", paths.publicationsStoragePath))?.id, "publication-boundary");
    await assert.rejects(access(join(paths.mediaRoot, "generated", "pose-publications", "publication-expired")), /ENOENT/);
    await access(join(paths.mediaRoot, "generated", "pose-publications", "publication-boundary", "variant-retention.png"));
    await access(join(paths.mediaRoot, "pose-assets", pose.id, "variant-retention.png"));
    assert.deepEqual(await cleanup({ ...paths, now: () => "2026-09-04T00:00:00.000Z" }), { removed: 0 });
  } finally {
    await rm(paths.root, { recursive: true, force: true });
  }
});
