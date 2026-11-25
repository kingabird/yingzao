import assert from "node:assert/strict";
import test from "node:test";
import { AI_TOOLS, SYSTEM_SECTIONS, WECHAT_SECTIONS } from "./product-sections";

test("category lists expose the approved first-level capabilities", () => {
  assert.deepEqual(WECHAT_SECTIONS.map((item) => item.title), ["选题", "文章草稿", "已完成"]);
  assert.deepEqual(AI_TOOLS.map((item) => item.title), ["文字转语音", "语音识别", "图片生成", "视频生成", "字幕制作"]);
  assert.deepEqual(SYSTEM_SECTIONS.map((item) => item.title), ["任务队列", "本地服务", "基础设置", "每周回顾"]);
  assert.deepEqual(SYSTEM_SECTIONS.at(-1), {
    id: "weekly-reviews", title: "每周回顾", description: "查看 Codex 自动任务生成的周度记录。", state: "available", href: "/weekly-reviews",
  });
});

test("unavailable category rows expose honest states without destinations", () => {
  assert.deepEqual(WECHAT_SECTIONS.map(({ state, href }) => [state, href]), [
    ["planned", undefined],
    ["planned", undefined],
    ["planned", undefined],
  ]);
  assert.deepEqual(AI_TOOLS.map(({ state, href }) => [state, href]), [
    ["available", "/tools/video-narration"],
    ["not-connected", undefined],
    ["not-connected", undefined],
    ["not-connected", undefined],
    ["not-connected", undefined],
  ]);
  assert.deepEqual(SYSTEM_SECTIONS.map(({ state, href }) => [state, href]), [
    ["planned", undefined],
    ["planned", undefined],
    ["planned", undefined],
    ["available", "/weekly-reviews"],
  ]);
});
