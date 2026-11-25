import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createVideoProject, getVideoProjectById } from "./video-projects";
import { saveUploadedVideoProjectDocument } from "./video-project-documents";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-documents-"));
  const storagePath = join(root, "video-projects.json");
  const mediaRoot = join(root, "media");
  const project = await createVideoProject(
    { title: "离岛来信", brief: "友情故事的海岛开篇。", aspectRatio: "16:9", targetDurationSec: 45 },
    { storagePath, idFactory: () => "island-letters", now: () => "2026-08-15T08:00:00.000Z" },
  );
  return { mediaRoot, project, storagePath };
}

test("video project documents persist discussion text and an owned concept-image copy", async () => {
  const { mediaRoot, project, storagePath } = await fixture();

  const saved = await saveUploadedVideoProjectDocument(
    {
      projectId: project.id,
      title: "故事概念｜上岛",
      body: "黎雾收到失联好友的来信，重返雾屿。",
      images: [{ label: "上岛概念总览", fileName: "island-overview.png", mimeType: "image/png", bytes: new Uint8Array([1, 2, 3]) }],
    },
    { storagePath, mediaRoot, idFactory: () => "document-1", now: () => "2026-08-15T08:01:00.000Z" },
  );

  assert.equal(saved?.document.title, "故事概念｜上岛");
  assert.equal(saved?.document.images[0]?.label, "上岛概念总览");
  assert.match(saved!.document.images[0]!.url, /\/api\/video-projects\/island-letters\/documents\/document-1\/images\//);
  assert.deepEqual(await readFile(saved!.imagePaths[0]!), Buffer.from([1, 2, 3]));

  const reloaded = await getVideoProjectById(project.id, storagePath);
  assert.equal(reloaded?.documents?.[0]?.body, "黎雾收到失联好友的来信，重返雾屿。");
  assert.equal(reloaded?.documents?.[0]?.images[0]?.file.mimeType, "image/png");
});

test("video project documents reject empty content and unsupported attachments", async () => {
  const { mediaRoot, project, storagePath } = await fixture();

  await assert.rejects(
    () => saveUploadedVideoProjectDocument({ projectId: project.id, title: "空文档", body: "", images: [] }, { storagePath, mediaRoot }),
    /文档正文不能为空/,
  );
  await assert.rejects(
    () => saveUploadedVideoProjectDocument({ projectId: project.id, title: "错误附件", body: "正文", images: [{ label: "视频", fileName: "clip.mp4", mimeType: "video/mp4", bytes: new Uint8Array([1]) }] }, { storagePath, mediaRoot }),
    /文档图片必须是图片/,
  );
});
