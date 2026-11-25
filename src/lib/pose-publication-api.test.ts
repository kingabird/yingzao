import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { POST as prepareXiaohongshu } from "@/app/api/pose-assets/[id]/publications/xiaohongshu/route";
import { GET as getHandoff } from "@/app/api/pose-publications/[id]/handoff/route";
import { GET as getImage } from "@/app/api/pose-publications/[id]/images/[imageId]/route";
import { PATCH as updateState } from "@/app/api/pose-publications/[id]/events/route";
import { addPoseVariant, createPoseAsset } from "./pose-assets";
import { trustedJsonRequest, trustedRequest } from "./test-request";

test("pose publication API prepares an authorized image handoff that stops at confirmation", async () => {
  const root = await mkdtemp(join(tmpdir(), "yingzao-pose-publication-api-"));
  const previous = { poses: process.env.YINGZAO_POSE_ASSETS_PATH, publications: process.env.YINGZAO_POSE_PUBLICATIONS_PATH, media: process.env.YINGZAO_MEDIA_PATH };
  process.env.YINGZAO_POSE_ASSETS_PATH = join(root, "pose-assets.json");
  process.env.YINGZAO_POSE_PUBLICATIONS_PATH = join(root, "pose-publications.json");
  process.env.YINGZAO_MEDIA_PATH = join(root, "media");
  try {
    const pose = await createPoseAsset({ name: "API 坐姿", summary: "准备发布", tags: ["坐姿"] }, { idFactory: () => "pose-api" });
    const variant = await addPoseVariant(pose.id, { name: "pose.png", type: "image/png", bytes: new Uint8Array([1, 2, 3]), label: "主要参考", role: "neutral" }, { variantIdFactory: () => "variant-api" });
    const response = await prepareXiaohongshu(trustedJsonRequest(`/api/pose-assets/${pose.id}/publications/xiaohongshu`, "POST", { variantIds: [variant.id] }), { params: Promise.resolve({ id: pose.id }) });
    assert.equal(response.status, 201);
    const prepared = await response.json() as { publication: { id: string; payload: { title: string } }; handoffToken: string };
    const authorization = { authorization: `Bearer ${prepared.handoffToken}` };
    assert.equal(prepared.publication.payload.title, pose.name);
    assert.equal((await getHandoff(new Request("http://localhost/api", { headers: authorization }), { params: Promise.resolve({ id: prepared.publication.id }) })).status, 200);
    const image = await getImage(new Request("http://localhost/api", { headers: authorization }), { params: Promise.resolve({ id: prepared.publication.id, imageId: variant.id }) });
    assert.equal(image.status, 200);
    assert.deepEqual([...new Uint8Array(await image.arrayBuffer())], [1, 2, 3]);
    for (const state of ["opening", "filling", "awaiting-confirmation"] as const) {
      const updated = await updateState(trustedRequest("/api/pose-publications", { method: "PATCH", headers: { ...authorization, "content-type": "application/json" }, body: JSON.stringify({ state }) }), { params: Promise.resolve({ id: prepared.publication.id }) });
      assert.equal(updated.status, 200);
    }
  } finally {
    if (previous.poses === undefined) delete process.env.YINGZAO_POSE_ASSETS_PATH; else process.env.YINGZAO_POSE_ASSETS_PATH = previous.poses;
    if (previous.publications === undefined) delete process.env.YINGZAO_POSE_PUBLICATIONS_PATH; else process.env.YINGZAO_POSE_PUBLICATIONS_PATH = previous.publications;
    if (previous.media === undefined) delete process.env.YINGZAO_MEDIA_PATH; else process.env.YINGZAO_MEDIA_PATH = previous.media;
    await rm(root, { recursive: true, force: true });
  }
});
