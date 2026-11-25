import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import { syncBuiltinESMExports } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { POST as createPose } from "@/app/api/pose-assets/route";
import { POST as uploadVariant } from "@/app/api/pose-assets/[id]/variants/route";
import { GET as readVariantFile } from "@/app/api/pose-assets/[id]/variants/[variantId]/file/route";
import { POST as revealVariant } from "@/app/api/pose-assets/[id]/variants/[variantId]/reveal-image/route";
import { PATCH as reviewVariant } from "@/app/api/pose-assets/[id]/variants/[variantId]/route";
import { addPoseVariant, createPoseAsset, getPoseVariantFile } from "./pose-assets";
import type { PoseAsset, PoseVariant } from "./pose-assets";
import { trustedJsonRequest, trustedRequest } from "./test-request";

test("review API validates origin, ownership, payload and revision before saving", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-review-api-"));
  const previous = process.env.YINGZAO_POSE_ASSETS_PATH;
  process.env.YINGZAO_POSE_ASSETS_PATH = join(root, "poses.json");
  try {
    const pose = await createPoseAsset({ name: "审片测试" });
    const variant = await addPoseVariant(pose.id, { name: "test.png", type: "image/png", bytes: new Uint8Array([1]), role: "original", label: "原图" }, { mediaRoot: join(root, "media") });
    const url = `/api/pose-assets/${pose.id}/variants/${variant.id}`;
    const context = { params: Promise.resolve({ id: pose.id, variantId: variant.id }) };
    const body = { status: "selected", note: "保留", expectedRevision: 2 };
    assert.equal((await reviewVariant(new Request(`http://127.0.0.1:3000${url}`, { method: "PATCH", headers: { origin: "https://untrusted.example", "content-type": "application/json" }, body: JSON.stringify(body) }), context)).status, 403);
    for (const invalid of [null, [], { ...body, status: "approved" }, { ...body, note: 3 }, { ...body, note: "x".repeat(2001) }, { ...body, expectedRevision: undefined }, { ...body, expectedRevision: "2" }]) {
      assert.equal((await reviewVariant(trustedJsonRequest(url, "PATCH", invalid), context)).status, 400);
    }
    assert.equal((await reviewVariant(trustedJsonRequest(url, "PATCH", body), { params: Promise.resolve({ id: "other", variantId: variant.id }) })).status, 404);
    const response = await reviewVariant(trustedJsonRequest(url, "PATCH", { ...body, primaryVariantId: "unowned", fileName: "injected.png" }), context);
    assert.equal(response.status, 200);
    const saved = await response.json() as PoseAsset;
    assert.equal(saved.primaryVariantId, variant.id);
    assert.equal(saved.variants[0].fileName, variant.fileName);
    assert.equal(saved.variants[0].review?.note, "保留");
    assert.equal((await reviewVariant(trustedJsonRequest(url, "PATCH", body), context)).status, 409);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_POSE_ASSETS_PATH; else process.env.YINGZAO_POSE_ASSETS_PATH = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test("protected pose routes create, upload and read an owned visual variant", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-api-"));
  const previousPosePath = process.env.YINGZAO_POSE_ASSETS_PATH;
  const previousMediaPath = process.env.YINGZAO_MEDIA_PATH;
  process.env.YINGZAO_POSE_ASSETS_PATH = join(root, "pose-assets.json");
  process.env.YINGZAO_MEDIA_PATH = join(root, "media");
  try {
    await writeFile(process.env.YINGZAO_POSE_ASSETS_PATH, JSON.stringify({ poses: [] }));
    const createResponse = await createPose(trustedJsonRequest("/api/pose-assets", "POST", { name: "交叉腿坐姿", summary: "双手支撑坐面", tags: ["坐姿"] }));
    assert.equal(createResponse.status, 201);
    const pose = await createResponse.json() as PoseAsset;

    const form = new FormData();
    form.set("file", new File([new Uint8Array([1, 2, 3])], "fused.png", { type: "image/png" }));
    form.set("label", "参考生成");
    form.set("role", "reference-generated");
    const uploadResponse = await uploadVariant(trustedRequest(`/api/pose-assets/${pose.id}/variants`, { method: "POST", body: form }), { params: Promise.resolve({ id: pose.id }) });
    assert.equal(uploadResponse.status, 201);
    const variant = await uploadResponse.json() as PoseVariant;
    assert.equal(variant.role, "reference-generated");

    const fileResponse = await readVariantFile(new Request(`http://127.0.0.1:3000/api/pose-assets/${pose.id}/variants/${variant.id}/file`), { params: Promise.resolve({ id: pose.id, variantId: variant.id }) });
    assert.equal(fileResponse.status, 200);
    assert.equal(fileResponse.headers.get("content-type"), "image/png");
    assert.deepEqual([...new Uint8Array(await fileResponse.arrayBuffer())], [1, 2, 3]);
  } finally {
    if (previousPosePath === undefined) delete process.env.YINGZAO_POSE_ASSETS_PATH; else process.env.YINGZAO_POSE_ASSETS_PATH = previousPosePath;
    if (previousMediaPath === undefined) delete process.env.YINGZAO_MEDIA_PATH; else process.env.YINGZAO_MEDIA_PATH = previousMediaPath;
    await rm(root, { recursive: true, force: true });
  }
});

test("image reveal enforces origin, variant ownership and file existence before invoking Finder", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-reveal-"));
  const previousPosePath = process.env.YINGZAO_POSE_ASSETS_PATH;
  const previousMediaPath = process.env.YINGZAO_MEDIA_PATH;
  process.env.YINGZAO_POSE_ASSETS_PATH = join(root, "poses.json");
  process.env.YINGZAO_MEDIA_PATH = join(root, "media");
  const commands: { executable: string; args: readonly string[] }[] = [];
  let exitCode = 0;
  t.mock.method(childProcess, "spawn", (executable: string, args: readonly string[]) => {
    commands.push({ executable, args });
    const child = new EventEmitter();
    setImmediate(() => child.emit("close", exitCode, null));
    return child;
  });
  syncBuiltinESMExports();
  try {
    const pose = await createPoseAsset({ name: "测试动作" });
    const other = await createPoseAsset({ name: "另一个动作" });
    const variant = await addPoseVariant(pose.id, { name: "test.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), role: "original", label: "原图" });
    const url = `/api/pose-assets/${pose.id}/variants/${variant.id}/reveal-image`;
    const context = { params: Promise.resolve({ id: pose.id, variantId: variant.id }) };
    assert.equal((await revealVariant(new Request(`http://127.0.0.1:3000${url}`, { method: "POST", headers: { origin: "https://untrusted.example" } }), context)).status, 403);
    assert.equal((await revealVariant(trustedRequest(url, { method: "POST" }), { params: Promise.resolve({ id: other.id, variantId: variant.id }) })).status, 404);
    assert.equal((await revealVariant(trustedRequest(url, { method: "POST" }), { params: Promise.resolve({ id: "missing", variantId: variant.id }) })).status, 404);
    assert.equal((await revealVariant(trustedJsonRequest(url, "POST", { filePath: "/tmp/arbitrary.png" }), context)).status, 415);
    assert.equal(commands.length, 0);

    const file = await getPoseVariantFile(pose.id, variant.id);
    const result = await revealVariant(trustedRequest(url, { method: "POST" }), context);
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { revealed: true });
    assert.deepEqual(commands, [{ executable: "/usr/bin/open", args: ["-R", file!.filePath] }]);
    exitCode = 1;
    assert.equal((await revealVariant(trustedRequest(url, { method: "POST" }), context)).status, 500);
    await rm(file!.filePath);
    assert.equal((await revealVariant(trustedRequest(url, { method: "POST" }), context)).status, 404);
    assert.equal(commands.length, 2);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    if (previousPosePath === undefined) delete process.env.YINGZAO_POSE_ASSETS_PATH; else process.env.YINGZAO_POSE_ASSETS_PATH = previousPosePath;
    if (previousMediaPath === undefined) delete process.env.YINGZAO_MEDIA_PATH; else process.env.YINGZAO_MEDIA_PATH = previousMediaPath;
    await rm(root, { recursive: true, force: true });
  }
});
