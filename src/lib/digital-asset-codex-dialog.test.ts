import assert from "node:assert/strict";
import test from "node:test";
import { buildCodexHandoffMessage, neutralPoseOptions } from "./codex-action-options";
import { poseAssetFixture } from "./test-support/digital-asset-fixtures";

test("Codex action choices expose one neutral model per active action", () => {
  const originalOnly = poseAssetFixture().variants[0];
  const choices = neutralPoseOptions([
    poseAssetFixture(),
    poseAssetFixture({ id: "archived", status: "archived" }),
    poseAssetFixture({ id: "original-only", variants: [originalOnly] }),
  ]);
  assert.equal(choices.length, 1);
  assert.equal(choices[0].variant.id, "neutral-standard");
  assert.equal(choices[0].variant.role, "neutral");
});

test("Codex handoff prompt keeps identity, outfit, and pose responsibilities separate", () => {
  const message = buildCodexHandoffMessage({
    mode: "new-outfit",
    assetName: "黎雾",
    outfitAssetName: "黑色西装穿搭",
    identityCount: 2,
    outfitCount: 1,
    requirements: {
      scene: "雨后的城市街角",
      outfit: "保持参考服饰的版型和配色",
      composition: "全身，平视机位",
      style: "写实时尚摄影",
      aspectRatio: "3:4",
      count: 2,
    },
  });

  assert.match(message, /场景：雨后的城市街角/);
  assert.match(message, /服饰要求：保持参考服饰的版型和配色/);
  assert.match(message, /构图与景别：全身，平视机位/);
  assert.match(message, /风格：写实时尚摄影/);
  assert.match(message, /画幅：3:4/);
  assert.match(message, /数量：2 张/);
  assert.match(message, /【人物身份控制】[\s\S]*第 1–2 张/);
  assert.match(message, /【服饰控制】[\s\S]*第 3 张/);
  assert.match(message, /服饰参考只提供服装版型、材质、颜色和穿着关系/);
  assert.match(message, /不要使用服饰参考中的脸型、五官、发型、体型、动作、背景或人物身份/);
  assert.doesNotMatch(message, /【动作控制】/);
  assert.match(message, /【组合规则】/);
  assert.match(message, /服饰资产“黑色西装穿搭”/);
});

test("fixed outfit prompt treats the confirmed look as both identity and clothing", () => {
  const message = buildCodexHandoffMessage({
    mode: "fixed-outfit",
    assetName: "黎雾",
    identityCount: 0,
    outfitCount: 1,
    poseName: "托腮并腿坐姿",
    requirements: {
      scene: "白色摄影棚",
      outfit: "黑色西装",
      composition: "半身正面",
      style: "写实棚拍",
      aspectRatio: "4:5",
      count: 1,
    },
  });

  assert.match(message, /【固定穿搭控制】/);
  assert.match(message, /第 1 张是数字人物“黎雾”已经确认的固定穿搭/);
  assert.match(message, /同时锁定人物身份与服装造型/);
  assert.doesNotMatch(message, /【人物身份控制】/);
  assert.doesNotMatch(message, /不要使用服饰参考中的脸型/);
  assert.match(message, /【动作控制】[\s\S]*第 2 张/);
});
