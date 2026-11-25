import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addPoseVariant, createPoseAsset, getPoseAssetById, removePoseVariant, updatePoseAsset, updatePoseVariantReview } from "./pose-assets";
import { readPoseReview } from "./pose-review";
import { AssetRevisionConflictError } from "./asset-revision";

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-poses-"));
  return { storagePath: join(root, "poses.json"), mediaRoot: join(root, "media"), idFactory: () => "pose-a", variantIdFactory: () => "variant-a", now: () => "2026-08-21T00:00:00.000Z" };
}

test("creates a pose and publishes its first variant as primary", async () => {
  const options = await setup();
  const pose = await createPoseAsset({ name: "优雅交叉坐姿", summary: "双手撑住坐面", tags: ["坐姿"] }, options);
  const variant = await addPoseVariant(pose.id, { name: "fused.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), label: "轻标注融合图", role: "fused" }, options);
  const updated = await getPoseAssetById(pose.id, options.storagePath);
  assert.equal(updated?.primaryVariantId, variant.id);
  assert.deepEqual([...await readFile(join(options.mediaRoot, "pose-assets", pose.id, variant.fileName))], [1, 2, 3]);
});

test("stores reference-generated images as reusable visual variants", async () => {
  const options = await setup();
  const pose = await createPoseAsset({ name: "参考动作", tags: [] }, options);
  const variant = await addPoseVariant(pose.id, {
    name: "generated.png",
    type: "image/png",
    bytes: new Uint8Array([1, 2, 3]),
    label: "参考生成 1",
    role: "reference-generated",
  }, options);
  const updated = await getPoseAssetById(pose.id, options.storagePath);
  assert.equal(variant.role, "reference-generated");
  assert.equal(updated?.variants[0]?.role, "reference-generated");
});

test("validates primary ownership and clears primary on removal", async () => {
  const options = await setup();
  const pose = await createPoseAsset({ name: "坐姿", tags: [] }, options);
  const variant = await addPoseVariant(pose.id, { name: "pose.png", type: "image/png", bytes: new Uint8Array([1]), label: "动作", role: "neutral" }, options);
  await assert.rejects(updatePoseAsset(pose.id, { primaryVariantId: "missing" }, options), /不属于当前动作/);
  assert.equal((await removePoseVariant(pose.id, variant.id, options))?.primaryVariantId, undefined);
});

test("archived poses reject new visual variants", async () => {
  const options = await setup();
  const pose = await createPoseAsset({ name: "已归档动作", tags: [] }, options);
  await updatePoseAsset(pose.id, { archived: true }, options);
  await assert.rejects(
    addPoseVariant(pose.id, { name: "pose.png", type: "image/png", bytes: new Uint8Array([1]), label: "动作", role: "neutral" }, options),
    /已归档/,
  );
});

test("per-image reviews persist independently of the primary, source file and other variants", async () => {
  const options = await setup();
  try {
    const pose = await createPoseAsset({ name: "审片测试" }, options);
    const image = { name: "pose.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), label: "原始图", role: "original" as const };
    const first = await addPoseVariant(pose.id, image, options);
    const second = await addPoseVariant(pose.id, image, { ...options, variantIdFactory: () => "variant-b" });
    assert.deepEqual(readPoseReview(second), { status: "unreviewed", note: "" });
    const reviewed = await updatePoseVariantReview(pose.id, second.id, { status: "selected", note: " 保留脚部接触 " }, { ...options, expectedRevision: 3 });
    assert.equal(reviewed?.revision, 4);
    assert.equal(reviewed?.primaryVariantId, first.id);
    assert.equal(reviewed?.variants[0].review, undefined);
    assert.deepEqual(readPoseReview(reviewed?.variants[1]), { status: "selected", note: "保留脚部接触" });
    assert.deepEqual([...await readFile(join(options.mediaRoot, "pose-assets", pose.id, second.fileName))], [1, 2, 3]);
    const reloaded = await getPoseAssetById(pose.id, options.storagePath);
    assert.deepEqual(reloaded, reviewed);
    await assert.rejects(updatePoseVariantReview(pose.id, second.id, { status: "needs-work", note: "过期备注" }, { ...options, expectedRevision: 3 }), AssetRevisionConflictError);
    const cleared = await updatePoseVariantReview(pose.id, second.id, { status: "unreviewed", note: "" }, { ...options, expectedRevision: 4 });
    assert.deepEqual(readPoseReview(cleared?.variants[1]), { status: "unreviewed", note: "" });
    const unchanged = await updatePoseVariantReview(pose.id, second.id, { status: "unreviewed", note: "" }, { ...options, expectedRevision: 5 });
    assert.equal(unchanged?.revision, 5);
    await assert.rejects(updatePoseVariantReview(pose.id, second.id, { status: "selected", note: "" }, options), /修订号/);
    await updatePoseAsset(pose.id, { archived: true }, options);
    await assert.rejects(updatePoseVariantReview(pose.id, second.id, { status: "selected", note: "" }, { ...options, expectedRevision: 6 }), /已归档/);
  } finally { await rm(options.storagePath.replace(/\/poses\.json$/, ""), { recursive: true, force: true }); }
});
