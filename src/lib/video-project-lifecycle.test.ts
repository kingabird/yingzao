import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { DELETE, GET, PATCH } from "@/app/api/video-projects/[id]/route";
import { createDigitalAssetWithReference, deleteDigitalAsset, getDigitalAssetById, getDigitalAssetUsages, upsertDigitalAssetLink } from "./digital-assets";
import { createPrompt, getPrompt, updatePrompt } from "./prompts";
import { digitalAssetFixture } from "./test-support/digital-asset-fixtures";
import { trustedJsonRequest } from "./test-request";
import { deleteVideoFrameSnapshot, saveUploadedVideoFrameSnapshot, saveVideoFrameSnapshot } from "./video-frame-snapshots";
import { saveUploadedVideoProjectDocument } from "./video-project-documents";
import { saveUploadedVideoProjectOutput } from "./video-project-output";
import {
  addVideoShot, createVideoProject, createVideoProjectVersion, getVideoProjectById, legacyVideoProjectFramePath,
  readVideoProjects, videoProjectFolderPath, videoProjectFramePath, videoProjectOutputPath,
} from "./video-projects";

const bytes = Buffer.from([1, 2, 3]);

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "yingzao-video-lifecycle-"));
  const options = { storagePath: join(root, "video-projects.json"), mediaRoot: join(root, "media") };
  const promptsPath = join(root, "prompts.json");
  const digitalAssetsPath = join(root, "digital-assets.json");
  const overrides = {
    YINGZAO_VIDEO_PROJECTS_PATH: options.storagePath,
    YINGZAO_MEDIA_PATH: options.mediaRoot,
    YINGZAO_PROMPTS_PATH: promptsPath,
    YINGZAO_DIGITAL_ASSETS_PATH: digitalAssetsPath,
  };
  for (const [key, value] of Object.entries(overrides)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
  }
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = await createVideoProject({ title: "测试项目", brief: "项目数据生命周期" }, options);
  const path = `/api/video-projects/${project.id}`;
  const context = { params: Promise.resolve({ id: project.id }) };
  return { root, options, project, path, context, promptsPath, digitalAssetsPath };
}

async function addFrame(projectId: string) {
  const shot = await addVideoShot(projectId, {
    title: "第一镜", durationSec: 15, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "", negativePrompt: "",
  });
  const saved = await saveUploadedVideoFrameSnapshot({
    projectId, shotId: shot!.shots[0].id, role: "first-frame", fileName: "scene.png", mimeType: "image/png", bytes,
  });
  return saved!.frame;
}

async function writeFixtureFile(file: string, contents = bytes) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
}

test("project archive and restore preserve versions, files and links, and confirmed deletion only removes owned data", async (t) => {
  const { options, project, path, context, promptsPath, digitalAssetsPath } = await fixture(t);
  const other = await createVideoProject({ title: "其他项目", brief: "保留" });
  const frame = await addFrame(project.id);
  const legacyFrame = legacyVideoProjectFramePath(project.id, frame.file.fileName, options.mediaRoot);
  const currentFrame = videoProjectFramePath(project.id, frame.file.fileName, options.mediaRoot);
  await mkdir(dirname(legacyFrame), { recursive: true });
  await rename(currentFrame, legacyFrame);
  const variant = await createVideoProjectVersion(project.id, { fromVersionId: "version-a", name: "备选" });
  const output = await saveUploadedVideoProjectOutput({
    projectId: project.id, versionId: variant!.activeVersionId, fileName: "输出.mp4", mimeType: "video/mp4", bytes,
  });
  const outputPath = videoProjectOutputPath(project.id, output!.output.file.fileName, options.mediaRoot, variant!.activeVersionId);
  const document = await saveUploadedVideoProjectDocument({
    projectId: project.id, title: "制作笔记", body: "测试文档",
    images: [{ label: "概念图", fileName: "concept.png", mimeType: "image/png", bytes }],
  });
  const ownFile = join(videoProjectFolderPath(project.id, options.mediaRoot), "手动放入的原始文件.mp4");
  const prompt = await createPrompt({
    title: "原提示词", category: "测试", positive: "城市街道", status: "draft", mediaType: "image", tags: [],
    parameters: {}, generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
    example: { kind: "gradient", theme: "ember", caption: "测试来源" },
    projectIds: [project.id, other.id],
    results: [{
      id: "generated", kind: "image", createdAt: "2026-11-25T00:00:00.000Z",
      file: { fileName: "generated.png", mimeType: "image/png", byteSize: bytes.length },
    }],
  }, promptsPath);
  const promptImage = join(options.mediaRoot, "generated", "prompts", prompt.id, "generated.png");
  const asset = digitalAssetFixture();
  const referenceImage = join(options.mediaRoot, "digital-assets", asset.id, asset.references[0].fileName);
  await Promise.all([writeFixtureFile(ownFile), writeFixtureFile(promptImage), writeFixtureFile(referenceImage)]);
  await writeFile(digitalAssetsPath, JSON.stringify({ assets: [asset] }));
  for (const targetId of [project.id, other.id]) {
    await upsertDigitalAssetLink(asset.id, { targetType: "video-project", targetId, role: "主角", note: "保留其他关联", referenceIds: ["front"] });
  }
  const linkedAsset = (await getDigitalAssetById(asset.id))!;

  const archived = await PATCH(trustedJsonRequest(path, "PATCH", { archived: true }), context);
  assert.equal(archived.status, 200);
  assert.ok((await archived.json()).archivedAt);
  assert.equal((await getVideoProjectById(project.id))?.versions?.length, 2);
  assert.deepEqual(await getPrompt(prompt.id), prompt);
  assert.deepEqual(await getDigitalAssetById(asset.id), linkedAsset);
  assert.deepEqual(await readFile(outputPath), bytes);
  const restored = await PATCH(trustedJsonRequest(path, "PATCH", { archived: false }), context);
  assert.equal(restored.status, 200);
  assert.equal((await restored.json()).archivedAt, undefined);
  assert.equal((await getVideoProjectById(project.id))?.documents?.length, 1);

  assert.equal((await DELETE(trustedJsonRequest(path, "DELETE", {}), context)).status, 400);
  const crossSite = new Request(`http://127.0.0.1:3000${path}`, {
    method: "DELETE", headers: { origin: "https://example.org", "content-type": "application/json" },
    body: JSON.stringify({ confirmed: true }),
  });
  assert.equal((await DELETE(crossSite, context)).status, 403);
  assert.equal((await GET(new Request(`http://127.0.0.1:3000${path}`), context)).status, 200);

  assert.equal((await DELETE(trustedJsonRequest(path, "DELETE", { confirmed: true }), context)).status, 204);
  assert.equal(await getVideoProjectById(project.id), undefined);
  assert.deepEqual((await readVideoProjects(undefined, { includeDeleting: true })).map((item) => item.id), [other.id]);
  for (const file of [legacyFrame, outputPath, ...document!.imagePaths]) {
    await assert.rejects(readFile(file), { code: "ENOENT" });
  }
  for (const file of [ownFile, promptImage, referenceImage]) assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await getPrompt(prompt.id), { ...prompt, projectIds: [other.id] });
  assert.deepEqual(await getDigitalAssetById(asset.id), {
    ...linkedAsset, revision: linkedAsset.revision + 1, videoProjectLinks: linkedAsset.videoProjectLinks.filter((link) => link.targetId === other.id),
  });
  assert.deepEqual((await updatePrompt(prompt.id, { ...prompt, projectIds: undefined }))?.projectIds, [other.id]);
  assert.equal((await DELETE(trustedJsonRequest(path, "DELETE", { confirmed: true }), context)).status, 204);
});

test("a cleanup failure is retryable and cannot remove files outside the project media tree", async (t) => {
  const { options, root, project, path, context } = await fixture(t);
  const frame = await addFrame(project.id);
  const file = videoProjectFramePath(project.id, frame.file.fileName, options.mediaRoot);
  const frames = dirname(file);
  const outsideDir = join(root, "originals");
  const outsideFile = join(outsideDir, frame.file.fileName);
  await rename(frames, outsideDir);
  await symlink(outsideDir, frames, "dir");

  const failed = await DELETE(trustedJsonRequest(path, "DELETE", { confirmed: true }), context);
  assert.equal(failed.status, 500);
  assert.equal((await failed.json()).code, "video_project_cleanup_pending");
  assert.equal(await getVideoProjectById(project.id), undefined);
  assert.deepEqual(await readVideoProjects(), []);
  assert.equal((await readVideoProjects(undefined, { includeDeleting: true }))[0]?.deleting, true);
  assert.equal((await PATCH(trustedJsonRequest(path, "PATCH", { archived: false }), context)).status, 404);
  assert.deepEqual(await readFile(outsideFile), bytes);
  await unlink(frames);

  assert.equal((await DELETE(trustedJsonRequest(path, "DELETE", { confirmed: true }), context)).status, 204);
  assert.deepEqual(await readVideoProjects(undefined, { includeDeleting: true }), []);
  assert.deepEqual(await readFile(outsideFile), bytes);
});

test("a keyframe using an asset in an inactive video version blocks permanent asset deletion", async t => {
  const { project, options } = await fixture(t);
  const shotProject = await addVideoShot(project.id, {
    title: "开场", durationSec: 15, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "", negativePrompt: "",
  });
  const shot = shotProject!.shots[0];
  const asset = await createDigitalAssetWithReference({ name: "服饰", kind: "outfit" }, {
    name: "outfit.png", type: "image/png", bytes, label: "正面", role: "other",
  });
  const snapshot = await saveVideoFrameSnapshot({
    projectId: project.id, shotId: shot.id, role: "first-frame",
    source: { type: "digital-asset-reference", parentId: asset.id, targetId: asset.references[0].id },
  });
  const frame = snapshot!.frame;
  const variant = await createVideoProjectVersion(project.id, { fromVersionId: "version-a", name: "备用版本" });

  await deleteVideoFrameSnapshot({ projectId: project.id, versionId: "version-a", shotId: shot.id, frameId: frame.id });
  const usages = [{
    type: "video-frame", targetId: project.id, name: project.title, slug: project.slug, versionId: variant!.activeVersionId,
    versionName: "备用版本", shotId: variant!.shots[0].id, shotOrder: 1, frameId: frame.id, label: frame.label, projectDeleting: false,
  }];
  assert.deepEqual(await getDigitalAssetUsages(asset.id), usages);
  assert.deepEqual(await deleteDigitalAsset(asset.id, { expectedRevision: asset.revision }), { deleted: false, usages });
  assert.equal((await getDigitalAssetById(asset.id))?.id, asset.id);
  assert.deepEqual(await readFile(join(options.mediaRoot, "digital-assets", asset.id, asset.references[0].fileName)), bytes);
});
