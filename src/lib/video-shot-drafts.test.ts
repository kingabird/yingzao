import assert from "node:assert/strict";
import test from "node:test";
import { applyVideoShotDraft } from "./video-shot-drafts";
import type { VideoProject, VideoShot } from "./video-projects";

function shot(id: string, order: number, title = id): VideoShot {
  return { id, order, sceneId: "scene-1", title, durationSec: 3, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "", negativePrompt: "", frames: [] };
}

function project(shots: VideoShot[]): VideoProject {
  return { id: "video-1", slug: "video-1", href: "/videos/video-1", title: "测试项目", brief: "测试简介", aspectRatio: "9:16", targetDurationSec: 9, scenes: [{ id: "scene-1", order: 1, title: "未分场", setting: "", timeOfDay: "" }], shots, createdAt: "2026-08-12T00:00:00.000Z", updatedAt: "2026-08-12T00:00:00.000Z" };
}

test("saving a shot draft applies it only to the persisted project payload", () => {
  const original = project([shot("one", 1), shot("two", 2)]);
  const next = applyVideoShotDraft(original, { isNew: false, insertionIndex: 0, shot: { ...original.shots[0], title: "已修改镜头", prompt: "新的镜头提示词" } });

  assert.equal(original.shots[0].title, "one");
  assert.equal(next.shots[0].title, "已修改镜头");
  assert.equal(next.shots[0].prompt, "新的镜头提示词");
});

test("saving a new shot draft inserts it below its originating shot and reorders the payload", () => {
  const original = project([shot("one", 1), shot("two", 2)]);
  const next = applyVideoShotDraft(original, { isNew: true, insertionIndex: 1, shot: shot("new", 2, "新增镜头") });

  assert.deepEqual(next.shots.map((item) => [item.id, item.order]), [["one", 1], ["new", 2], ["two", 3]]);
  assert.deepEqual(original.shots.map((item) => [item.id, item.order]), [["one", 1], ["two", 2]]);
});

test("saving an edited shot draft keeps every structured script field", () => {
  const original = project([shot("one", 1)]);
  const revised = { ...original.shots[0], purpose: "建立氛围", actionEmotion: "缓步前行", camera: "50mm 中景", sound: "街道环境声", negativePrompt: "不要水印" };
  const next = applyVideoShotDraft(original, { isNew: false, insertionIndex: 0, shot: revised });

  assert.deepEqual(next.shots[0], revised);
});
