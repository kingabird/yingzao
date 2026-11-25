import assert from "node:assert/strict";
import { access, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { deleteVideoProjectOutput, saveUploadedVideoProjectOutput } from "./video-project-output";
import { videoProjectOutputPath } from "./video-project-media";
import { createVideoProject, createVideoProjectVersion, getVideoProjectById } from "./video-project-repository";
import { VideoProjectValidationError } from "./video-project-schema";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-output-"));
  const storagePath = join(root, "video-projects.json");
  const mediaRoot = join(root, "media");
  const project = await createVideoProject({ title: "项目成片", brief: "验证项目内成片上传。" }, { storagePath, idFactory: () => "video-output" });
  return { storagePath, mediaRoot, project };
}

test("uploads one project-only output video and replaces only its previous project copy", async () => {
  const { storagePath, mediaRoot, project } = await fixture();
  const first = await saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "first-cut.mp4", mimeType: "video/mp4", bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]) }, { storagePath, mediaRoot, idFactory: () => "output-1", now: () => "2026-08-14T01:00:00.000Z" });

  assert.deepEqual(first?.output, {
    id: "output-1",
    label: "first-cut.mp4",
    source: { type: "user-provided", originalFileName: "first-cut.mp4" },
    file: { fileName: "output-1.mp4", mimeType: "video/mp4", byteSize: 8 },
    sha256: "d9f1cb99ee21291800d5e62bd9bca07850461d7d8096afc4150a52dc8554d49f",
    createdAt: "2026-08-14T01:00:00.000Z",
  });
  await access(videoProjectOutputPath(project.id, "output-1.mp4", mediaRoot));

  const second = await saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "final-cut.webm", mimeType: "video/webm", bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]) }, { storagePath, mediaRoot, idFactory: () => "output-2", now: () => "2026-08-14T01:02:00.000Z" });

  assert.equal(second?.project.outputVideo?.file.fileName, "output-2.webm");
  assert.equal(second?.project.outputVideo?.source.originalFileName, "final-cut.webm");
  assert.deepEqual(await getVideoProjectById(project.id, storagePath), second?.project);
  await access(videoProjectOutputPath(project.id, "output-2.webm", mediaRoot));
  await assert.rejects(() => access(videoProjectOutputPath(project.id, "output-1.mp4", mediaRoot)));
});

test("rejects empty or non-video project output uploads before writing a project copy", async () => {
  const { storagePath, mediaRoot, project } = await fixture();

  await assert.rejects(() => saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "poster.png", mimeType: "image/png", bytes: new Uint8Array([137, 80, 78, 71]) }, { storagePath, mediaRoot }), VideoProjectValidationError);
  await assert.rejects(() => saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "empty.mp4", mimeType: "video/mp4", bytes: new Uint8Array() }, { storagePath, mediaRoot }), VideoProjectValidationError);
});

test("deletes only the project output copy and leaves its project record without an output", async () => {
  const { storagePath, mediaRoot, project } = await fixture();
  await saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "final-cut.mp4", mimeType: "video/mp4", bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]) }, { storagePath, mediaRoot, idFactory: () => "output-delete" });

  const removed = await deleteVideoProjectOutput({ projectId: project.id }, { storagePath, mediaRoot });

  assert.equal(removed?.output.id, "output-delete");
  assert.equal(removed?.project.outputVideo, undefined);
  assert.equal((await getVideoProjectById(project.id, storagePath))?.outputVideo, undefined);
  await assert.rejects(() => access(videoProjectOutputPath(project.id, "output-delete.mp4", mediaRoot)));
});

test("each derived version keeps an independent project output copy", async () => {
  const { storagePath, mediaRoot, project } = await fixture();
  await saveUploadedVideoProjectOutput({ projectId: project.id, fileName: "version-a.mp4", mimeType: "video/mp4", bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]) }, { storagePath, mediaRoot, idFactory: () => "output-a" });
  const derived = await createVideoProjectVersion(project.id, { fromVersionId: "version-a", name: "备选剪辑" }, { storagePath, idFactory: () => "version-b" });
  const child = await saveUploadedVideoProjectOutput({ projectId: project.id, versionId: "version-b", fileName: "version-b.mp4", mimeType: "video/mp4", bytes: new Uint8Array([0, 0, 0, 24, 102, 116, 121, 113]) }, { storagePath, mediaRoot, idFactory: () => "output-b" });

  assert.equal(derived?.outputVideo, undefined);
  assert.equal(child?.project.outputVideo?.id, "output-b");
  assert.equal((await getVideoProjectById(project.id, storagePath, "version-a"))?.outputVideo?.id, "output-a");
  await access(videoProjectOutputPath(project.id, "output-a.mp4", mediaRoot));
  await access(videoProjectOutputPath(project.id, "output-b.mp4", mediaRoot, "version-b"));
});
