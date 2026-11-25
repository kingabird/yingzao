import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPoseAsset, addPoseVariant, updatePoseAsset } from "./pose-assets";
import { createPrompt } from "./prompts";
import { buildPromptPoseContext, PromptPoseContextError } from "./prompt-pose-context";

const promptInput = {
  title: "pose context",
  category: "test",
  tags: [],
  status: "draft" as const,
  mediaType: "image" as const,
  parameters: {},
  generation: { kind: "image" as const, mode: "generate" as const, settings: { count: 1, referenceAssets: [], poseReference: { poseId: "pose-1", variantId: "variant-1" } } },
  positive: "portrait",
  negative: "",
  source: "test",
  note: "",
  example: { kind: "gradient" as const, theme: "neutral", caption: "test" },
  results: [],
  projectIds: [],
};

test("buildPromptPoseContext resolves a current pose reference into an owned image", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-context-"));
  const poseStoragePath = join(root, "poses.json");
  const promptStoragePath = join(root, "prompts.json");
  const mediaRoot = join(root, "media");
  try {
    await writeFile(poseStoragePath, JSON.stringify({ poses: [] }));
    await writeFile(promptStoragePath, JSON.stringify({ prompts: [] }));
    await createPoseAsset({ name: "交叉腿坐姿" }, { storagePath: poseStoragePath, mediaRoot, idFactory: () => "pose-1" });
    await addPoseVariant("pose-1", { name: "fused.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), label: "融合参考", role: "fused" }, { storagePath: poseStoragePath, mediaRoot, variantIdFactory: () => "variant-1" });
    const prompt = await createPrompt(promptInput, promptStoragePath);

    const context = await buildPromptPoseContext(prompt.id, { promptStoragePath, poseStoragePath, mediaRoot });
    assert.deepEqual(context, {
      poseId: "pose-1",
      revision: 2,
      name: "交叉腿坐姿",
      summary: "",
      variantId: "variant-1",
      variantRole: "fused",
      variantLabel: "融合参考",
      mimeType: "image/png",
      byteSize: 3,
      filePath: join(mediaRoot, "pose-assets", "pose-1", "variant-1.png"),
      fileUrl: "/api/pose-assets/pose-1/variants/variant-1/file",
    });

    await updatePoseAsset("pose-1", { archived: true }, { storagePath: poseStoragePath, mediaRoot });
    await assert.rejects(
      () => buildPromptPoseContext(prompt.id, { promptStoragePath, poseStoragePath, mediaRoot }),
      (error: unknown) => error instanceof PromptPoseContextError && /已归档/.test(error.message),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
