import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addPoseVariant, createPoseAsset, getPoseVariantFile, updatePoseAsset } from "./pose-assets";
import { resolvePosePromptSeed } from "./pose-prompt-draft";
import { createPosePromptDraft } from "./prompt-client-state";
import { posePromptDraftHref } from "./pose-review";

test("pose handoff seeds an unsaved image draft with the exact candidate and no identity or outfit reference", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-draft-"));
  const options = { storagePath: join(root, "poses.json"), mediaRoot: join(root, "media") };
  try {
    const pose = await createPoseAsset({ name: "交叠坐姿" }, options);
    const input = { name: "pose.png", type: "image/png", bytes: new Uint8Array([1]), role: "original" as const, label: "动作图" };
    await addPoseVariant(pose.id, input, options);
    const candidate = await addPoseVariant(pose.id, input, options);
    const before = await readFile(options.storagePath, "utf8");
    const seed = await resolvePosePromptSeed(pose.id, candidate.id, options);
    const draft = createPosePromptDraft(seed);
    assert.equal(draft.status, "draft");
    assert.equal(draft.mediaType, "image");
    assert.deepEqual(draft.generation, { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [], poseReference: { poseId: pose.id, variantId: candidate.id } } });
    assert.equal(draft.positive, "");
    assert.deepEqual(draft.results, []);
    assert.deepEqual(draft.projectIds, []);
    assert.equal(await readFile(options.storagePath, "utf8"), before);
    const href = new URL(posePromptDraftHref("带 / 空格", "候选 ?&"), "http://localhost");
    assert.equal(href.searchParams.get("pose"), "带 / 空格");
    assert.equal(href.searchParams.get("variant"), "候选 ?&");
    await assert.rejects(resolvePosePromptSeed(pose.id, undefined, options), /同时指定/);
    await assert.rejects(resolvePosePromptSeed(pose.id, "missing", options), /已不存在/);
    await assert.rejects(resolvePosePromptSeed("other", candidate.id, options), /已不存在/);
    const file = await getPoseVariantFile(pose.id, candidate.id, options);
    await rm(file!.filePath);
    await assert.rejects(resolvePosePromptSeed(pose.id, candidate.id, options), /文件缺失/);
    await updatePoseAsset(pose.id, { archived: true }, options);
    await assert.rejects(resolvePosePromptSeed(pose.id, candidate.id, options), /已归档/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
