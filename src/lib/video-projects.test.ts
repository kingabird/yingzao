import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { addVideoFrameSnapshot, addVideoShot, createVideoProject, createVideoProjectVersion, getVideoProjectById, readVideoProjects, updateVideoProject } from "./video-project-repository";
import { buildVideoPromptPackage, reviewVideoProject } from "./video-project-review";
import { VideoProjectValidationError } from "./video-project-schema";
import { composeVideoShotPrompt, extractVideoShotImagePrompt, normalizeVideoShotPrompt } from "./video-shot-prompts";
import { groupVideoShotsByScene } from "./video-scenes";

async function storagePath() {
  return join(await mkdtemp(join(tmpdir(), "yingzao-video-projects-")), "video-projects.json");
}

test("video projects persist a local storyboard and derive a preflight review", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "第二杯咖啡", brief: "女孩走到咖啡馆，收到第二杯咖啡。", aspectRatio: "9:16", targetDurationSec: 15 }, { storagePath: path, idFactory: () => "video-1", now: () => "2026-08-10T08:00:00.000Z" });
  const withShot = await addVideoShot(project.id, { id: "shot-1", title: "走近咖啡馆", durationSec: 15, purpose: "建立期待", actionEmotion: "她自然走近，神情安静而好奇。", camera: "50mm 跟拍", sound: "街道环境声", prompt: "写实电影静帧摄影，女孩走向户外咖啡馆。", negativePrompt: "脸部虚化、额外人物" }, { storagePath: path, now: () => "2026-08-10T08:01:00.000Z" });
  assert.equal(withShot?.shots.length, 1);
  assert.match(composeVideoShotPrompt(withShot!.shots[0]), /动作与情绪：她自然走近/);
  assert.match(composeVideoShotPrompt(withShot!.shots[0]), /避免：脸部虚化/);
  assert.equal(reviewVideoProject(withShot!).ready, false);
  assert.equal((await readVideoProjects(path))[0].durationSec, 15);
  const saved = JSON.parse(await readFile(path, "utf8"));
  assert.equal(saved.projects[0].href, "/videos/video-video-1");
});

test("a legacy video project library stays unchanged on read and upgrades with a backup on first write", async () => {
  const path = await storagePath();
  const project = await createVideoProject(
    { title: "旧资料库", brief: "在首次修改前保持旧文件不变" },
    { storagePath: path, idFactory: () => "legacy-video", now: () => "2026-08-31T00:00:00.000Z" },
  );
  const created = JSON.parse(await readFile(path, "utf8"));
  delete created.schemaVersion;
  delete created.revision;
  const legacyText = `${JSON.stringify(created, null, 2)}\n`;
  await writeFile(path, legacyText, "utf8");

  assert.equal((await readVideoProjects(path))[0].id, project.id);
  assert.equal(await readFile(path, "utf8"), legacyText);

  await updateVideoProject(project.id, {
    title: "旧资料库已升级",
    brief: project.brief,
    aspectRatio: project.aspectRatio,
    targetDurationSec: project.targetDurationSec,
    scenes: project.scenes,
    shots: project.shots,
  }, { storagePath: path, now: () => "2026-08-31T00:01:00.000Z" });

  const upgraded = JSON.parse(await readFile(path, "utf8"));
  assert.equal(upgraded.schemaVersion, 1);
  assert.equal(upgraded.revision, 1);
  assert.equal(upgraded.projects[0].title, "旧资料库已升级");
  const backups = await readdir(`${path}.backups`);
  assert.equal(backups.length, 1);
  assert.equal(await readFile(join(`${path}.backups`, backups[0]), "utf8"), legacyText);
});

test("legacy storyboards gain one default scene without changing their shot order", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "场次迁移", brief: "保留已有镜头顺序" }, { storagePath: path, idFactory: () => "scene-migration" });
  await addVideoShot(project.id, { id: "shot-1", title: "第一镜", durationSec: 6, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "第一镜提示词", negativePrompt: "" }, { storagePath: path });
  await addVideoShot(project.id, { id: "shot-2", title: "第二镜", durationSec: 9, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "第二镜提示词", negativePrompt: "" }, { storagePath: path });

  const restored = await getVideoProjectById(project.id, path);

  assert.deepEqual(restored?.scenes, [{ id: "scene-1", order: 1, title: "未分场", setting: "", timeOfDay: "" }]);
  assert.deepEqual(restored?.shots.map((shot) => [shot.id, shot.order, shot.sceneId]), [["shot-1", 1, "scene-1"], ["shot-2", 2, "scene-1"]]);
});

test("a version saves scene details and assigns its shots to the selected scene", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "场次保存", brief: "保存一个室内夜景" }, { storagePath: path, idFactory: () => "scene-save" });

  const updated = await updateVideoProject(project.id, {
    title: "场次保存",
    brief: "保存一个室内夜景",
    aspectRatio: "9:16",
    targetDurationSec: 6,
    scenes: [
      { id: "scene-1", order: 1, title: "店外", setting: "咖啡馆外", timeOfDay: "夜" },
      { id: "scene-2", order: 2, title: "店内", setting: "咖啡馆内", timeOfDay: "夜" },
    ],
    shots: [{ id: "shot-1", order: 1, sceneId: "scene-2", title: "推开门", durationSec: 6, purpose: "进入室内", actionEmotion: "", camera: "", sound: "", prompt: "推开咖啡馆门", negativePrompt: "", frames: [] }],
  }, { storagePath: path });

  assert.deepEqual(updated?.scenes.map((scene) => [scene.id, scene.order, scene.title]), [["scene-1", 1, "店外"], ["scene-2", 2, "店内"]]);
  assert.equal(updated?.shots[0].sceneId, "scene-2");
});

test("prompt packages include scene context for each generated shot", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "场次提示词包", brief: "把场景交给视频生成" }, { storagePath: path, idFactory: () => "scene-package" });
  const updated = await updateVideoProject(project.id, {
    title: "场次提示词包",
    brief: "把场景交给视频生成",
    aspectRatio: "9:16",
    targetDurationSec: 6,
    scenes: [{ id: "scene-1", order: 1, title: "店外", setting: "咖啡馆外", timeOfDay: "夜" }],
    shots: [{ id: "shot-1", order: 1, sceneId: "scene-1", title: "推开门", durationSec: 6, purpose: "进入室内", actionEmotion: "", camera: "", sound: "", prompt: "推开咖啡馆门", negativePrompt: "", frames: [] }],
  }, { storagePath: path });

  const packageData = buildVideoPromptPackage(updated!);

  assert.deepEqual(packageData.scenes, [{ id: "scene-1", order: 1, title: "店外", setting: "咖啡馆外", timeOfDay: "夜" }]);
  assert.deepEqual(packageData.shots[0].scene, { id: "scene-1", order: 1, title: "店外", setting: "咖啡馆外", timeOfDay: "夜" });
});

test("storyboard groups shots under every scene in scene order", () => {
  const groups = groupVideoShotsByScene(
    [{ id: "scene-2", order: 2, title: "店内", setting: "", timeOfDay: "" }, { id: "scene-1", order: 1, title: "店外", setting: "", timeOfDay: "" }],
    [
      { id: "shot-2", order: 2, sceneId: "scene-2" },
      { id: "shot-1", order: 1, sceneId: "scene-1" },
      { id: "shot-3", order: 3, sceneId: "scene-2" },
    ],
  );

  assert.deepEqual(groups.map(({ scene, shots }) => [scene.id, shots.map((shot) => shot.id)]), [["scene-1", ["shot-1"]], ["scene-2", ["shot-2", "shot-3"]]]);
});

test("video project update rejects invalid shot data and creates portable prompt packages", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "测试", brief: "brief" }, { storagePath: path, idFactory: () => "video-2" });
  await assert.rejects(() => updateVideoProject(project.id, { title: "测试", brief: "brief", aspectRatio: "4:3" as never, targetDurationSec: 15, scenes: project.scenes, shots: [] }, { storagePath: path }), VideoProjectValidationError);
  await addVideoShot(project.id, { id: "shot-2", title: "特写", durationSec: 15, purpose: "收束", actionEmotion: "她轻推咖啡碟", camera: "50mm 特写", sound: "杯碟轻响", prompt: "手推咖啡碟的特写", negativePrompt: "手指畸形" }, { storagePath: path });
  const withFrame = await addVideoFrameSnapshot(project.id, "shot-2", {
    id: "frame-1", label: "会话提供图", role: "first-frame", source: { type: "user-provided", parentId: "conversation", targetId: "coffee-frame", originalUrl: "user-provided://conversation/coffee-frame" }, file: { fileName: "frame.png", mimeType: "image/png", byteSize: 12 }, sha256: "abc123", createdAt: "2026-08-10T08:00:00.000Z",
  }, { storagePath: path });
  assert.equal(reviewVideoProject(withFrame!).ready, true);
  const packageData = buildVideoPromptPackage(withFrame!);
  assert.match(packageData.shots[0].promptText, /手推咖啡碟/);
  assert.match(packageData.continuity, /50mm/);
  assert.match(packageData.shots[0].frames[0].url, /\?version=version-a$/);
});

test("deriving a version keeps the parent script intact and starts without an output", async () => {
  const path = await storagePath();
  const project = await createVideoProject({ title: "版本测试", brief: "同一主题的不同版本" }, { storagePath: path, idFactory: () => "project-version" });
  await addVideoShot(project.id, { id: "parent-shot", title: "原始镜头", durationSec: 15, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "原脚本", negativePrompt: "" }, { storagePath: path });
  const derived = await createVideoProjectVersion(project.id, { fromVersionId: "version-a", name: "叙事版" }, { storagePath: path, idFactory: () => "version-b" });
  assert.equal(derived?.activeVersionId, "version-b");
  assert.equal(derived?.versions?.length, 2);
  assert.equal(derived?.shots[0].title, "原始镜头");
  assert.notEqual(derived?.shots[0].id, "parent-shot");
  assert.equal(derived?.outputVideo, undefined);
  assert.equal((await getVideoProjectById(project.id, path, "version-a"))?.shots[0].id, "parent-shot");
});

test("editing a legacy script does not append its old structured sections again", () => {
  const prompt = composeVideoShotPrompt({
    prompt: "女孩走向咖啡馆。\n叙事目的：建立期待。\n动作与情绪：她自然走近。\n镜头语言：50mm 跟拍。\n声音提示：街道环境声。\n避免：脸部虚化。",
    purpose: "建立期待。",
    actionEmotion: "她自然走近。",
    camera: "50mm 跟拍。",
    sound: "街道环境声。",
    negativePrompt: "脸部虚化。",
  });

  assert.equal(prompt, "画面提示词：女孩走向咖啡馆。\n叙事目的：建立期待。\n动作与情绪：她自然走近。\n镜头语言：50mm 跟拍。\n声音提示：街道环境声。\n避免：脸部虚化。");
});

test("a script edited in the unified field stays a single saved prompt", () => {
  assert.equal(normalizeVideoShotPrompt("新的完整镜头脚本"), "新的完整镜头脚本");
  assert.equal(normalizeVideoShotPrompt("【镜头提示词】\n新的完整镜头脚本"), "【镜头提示词】\n新的完整镜头脚本");
});

test("a unified saved script keeps user-removed section labels", () => {
  assert.equal(composeVideoShotPrompt({ prompt: "写实电影镜头\n叙事目的：保留用户输入的原文。", purpose: "", actionEmotion: "", camera: "", sound: "", negativePrompt: "" }), "写实电影镜头\n叙事目的：保留用户输入的原文。");
});

test("editing a legacy combined script separates the image text without clearing its fields", () => {
  const combined = "【镜头提示词】\n画面提示词：咖啡馆里的中景。\n叙事目的：建立期待。\n动作与情绪：她放慢脚步。";
  assert.equal(extractVideoShotImagePrompt(combined), "咖啡馆里的中景。");
  assert.equal(composeVideoShotPrompt({ prompt: combined, purpose: "建立期待。", actionEmotion: "她放慢脚步。", camera: "50mm", sound: "环境声", negativePrompt: "不要水印" }), "画面提示词：咖啡馆里的中景。\n叙事目的：建立期待。\n动作与情绪：她放慢脚步。\n镜头语言：50mm\n声音提示：环境声\n避免：不要水印");
});
