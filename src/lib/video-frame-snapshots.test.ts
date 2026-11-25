import assert from "node:assert/strict";
import { access, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deleteVideoFrameSnapshot, saveUploadedVideoFrameSnapshot } from "./video-frame-snapshots";
import { videoProjectFramePath } from "./video-project-media";
import { addVideoShot, createVideoProject, getVideoProjectById } from "./video-project-repository";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-frames-"));
  const storagePath = join(root, "video-projects.json");
  const mediaRoot = join(root, "media");
  const project = await createVideoProject({ title: "关键帧上传", brief: "验证项目内图片快照。" }, { storagePath, idFactory: () => "video-upload" });
  await addVideoShot(project.id, { id: "shot-upload", title: "上传镜头", durationSec: 15, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "镜头提示词", negativePrompt: "" }, { storagePath });
  return { storagePath, mediaRoot, project };
}

test("uploads a user image as a project-only keyframe snapshot", async () => {
  const { storagePath, mediaRoot, project } = await fixture();
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const result = await saveUploadedVideoFrameSnapshot({
    projectId: project.id,
    shotId: "shot-upload",
    role: "reference",
    fileName: "coffee-frame.png",
    mimeType: "image/png",
    bytes,
    label: "咖啡馆参考帧",
  }, { storagePath, mediaRoot, idFactory: () => "uploaded-frame", now: () => "2026-08-11T00:00:00.000Z" });

  assert.equal(result?.frame.source.type, "user-provided");
  assert.equal(result?.frame.label, "咖啡馆参考帧");
  assert.deepEqual(result?.frame.file, { fileName: "uploaded-frame.png", mimeType: "image/png", byteSize: bytes.byteLength });
  assert.deepEqual(await getVideoProjectById(project.id, storagePath), result?.project);
  await access(videoProjectFramePath(project.id, "uploaded-frame.png", mediaRoot));
});

test("deletes only the project keyframe snapshot", async () => {
  const { storagePath, mediaRoot, project } = await fixture();
  const uploaded = await saveUploadedVideoFrameSnapshot({
    projectId: project.id,
    shotId: "shot-upload",
    role: "reference",
    fileName: "coffee-frame.webp",
    mimeType: "image/webp",
    bytes: new Uint8Array([82, 73, 70, 70]),
    label: "待删除参考帧",
  }, { storagePath, mediaRoot, idFactory: () => "removable-frame" });

  const result = await deleteVideoFrameSnapshot({ projectId: project.id, shotId: "shot-upload", frameId: uploaded!.frame.id }, { storagePath, mediaRoot });

  assert.equal(result?.frame.id, "removable-frame");
  assert.equal(result?.project.shots[0].frames.length, 0);
  await assert.rejects(() => access(videoProjectFramePath(project.id, "removable-frame.webp", mediaRoot)));
});
