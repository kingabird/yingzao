import assert from "node:assert/strict";
import test from "node:test";
import type { Capture } from "./captures";
import type { Prompt } from "./prompts";
import { captureToPromptDraft, composeImage2Prompt, composePromptStructure, composePromptWithAction, formatPromptForCopy, preferredPromptLanguage, removePreviewAsset, resolveAdjacentPreviewId, resolveAdjacentPreviewTransition, resolvePromptResult, restorePromptSourceText, toPromptDraft } from "./prompt-detail";
import { emptyImagePromptStructure, emptyPromptStructure } from "./prompt-structure";

const prompt: Prompt = {
  id: "detail-test",
  title: "云层散射",
  category: "科学可视化",
  tags: ["天空", "科普"],
  status: "published",
  mediaType: "image",
  parameters: { aspectRatio: "16:9", styleHint: "自然纪录片" },
  generation: {
    kind: "image",
    mode: "edit",
    settings: { count: 1, referenceAssets: [{ assetId: "reference-1", role: "character" }] },
  },
  positive: "穿过云层的蓝色散射",
  negative: "过曝",
  isFavorite: false,
  positiveZh: "穿过云层的蓝色散射",
  negativeZh: "过曝",
  sourceText: "穿过云层的蓝色散射",
  source: "Codex",
  note: "保留参数",
  example: { kind: "gradient", theme: "sky", caption: "示例" },
  results: [{ id: "result-1", kind: "image", url: "/result.png", createdAt: "2026-08-01T00:00:00.000Z" }],
  projectIds: ["video-1"],
  createdAt: "2026-07-31T00:00:00.000Z",
  updatedAt: "2026-08-01T00:00:00.000Z",
  versions: [],
};

test("toPromptDraft preserves fields hidden by the detail editor", () => {
  const draft = toPromptDraft(prompt);

  assert.equal(draft.parameters.styleHint, "自然纪录片");
  assert.deepEqual(draft.generation, prompt.generation);
  assert.deepEqual(draft.category, "科学可视化");
  assert.deepEqual(draft.tags, ["天空", "科普"]);
  assert.deepEqual(draft.results, prompt.results);
  assert.deepEqual(draft.projectIds, ["video-1"]);
  assert.equal(draft.positiveZh, "穿过云层的蓝色散射");
  assert.equal(draft.negativeZh, "过曝");
  assert.equal(draft.isFavorite, false);
});

test("formatPromptForCopy includes both positive and negative prompts", () => {
  assert.equal(formatPromptForCopy("主体：雨夜街道", "不要文字"), "正向提示词：\n主体：雨夜街道\n\n负向提示词：\n不要文字");
  assert.equal(formatPromptForCopy("warm portrait", ""), "正向提示词：\nwarm portrait\n\n负向提示词：\n");
});

test("composePromptWithAction appends one active action without changing the base prompt", () => {
  const basePrompt = "人物躺在白色床铺上，柔和俯拍人像。";

  assert.equal(
    composePromptWithAction(basePrompt, "一只手轻触头发，目光看向镜头附近。"),
    "人物躺在白色床铺上，柔和俯拍人像。\n\n当前动作：\n一只手轻触头发，目光看向镜头附近。",
  );
  assert.equal(composePromptWithAction(basePrompt, ""), basePrompt);
  assert.equal(basePrompt, "人物躺在白色床铺上，柔和俯拍人像。");
});

test("resolvePromptResult defaults to the latest result and selects an explicit result", () => {
  const results = [
    { id: "first", kind: "image" as const, url: "/first.png", createdAt: "2026-07-31T00:00:00.000Z" },
    { id: "latest", kind: "image" as const, url: "/latest.png", createdAt: "2026-08-01T00:00:00.000Z" },
  ];

  assert.equal(resolvePromptResult(results, "")?.id, "latest");
  assert.equal(resolvePromptResult(results, "first")?.id, "first");
});

test("preferredPromptLanguage defaults to Chinese when a Chinese translation exists", () => {
  assert.equal(preferredPromptLanguage(prompt), "zh");
  assert.equal(preferredPromptLanguage({ ...prompt, positiveZh: undefined, negativeZh: undefined }), "source");
});

test("resolveAdjacentPreviewId loops across preview items in both directions", () => {
  const items = [{ id: "first" }, { id: "second" }, { id: "third" }];

  assert.equal(resolveAdjacentPreviewId(items, "first", -1), "third");
  assert.equal(resolveAdjacentPreviewId(items, "third", 1), "first");
  assert.equal(resolveAdjacentPreviewId(items, "second", 1), "third");
  assert.equal(resolveAdjacentPreviewId([], "", 1), "");
});

test("preview navigation exposes its slide direction with the next item", () => {
  const items = [{ id: "first" }, { id: "second" }, { id: "third" }];

  assert.deepEqual(resolveAdjacentPreviewTransition(items, "third", 1), { id: "first", direction: 1 });
  assert.deepEqual(resolveAdjacentPreviewTransition(items, "first", -1), { id: "third", direction: -1 });
});

test("removePreviewAsset selects the next remaining preview when deleting the active image", () => {
  const items = [{ id: "first" }, { id: "second" }, { id: "third" }];

  assert.deepEqual(removePreviewAsset(items, "second", "second"), { items: [{ id: "first" }, { id: "third" }], activeId: "third" });
  assert.deepEqual(removePreviewAsset(items, "third", "first"), { items: [{ id: "second" }, { id: "third" }], activeId: "third" });
  assert.deepEqual(removePreviewAsset([{ id: "only" }], "only", "only"), { items: [], activeId: "" });
});

test("captureToPromptDraft carries captured text and provenance into the editor", () => {
  const capture: Capture = {
    id: "capture-1",
    kind: "text",
    rawText: "cinematic rainy street\nwith warm reflections",
    sourceTitle: "Collected prompt examples",
    sourceUrl: "https://example.com/prompts",
    imageUrl: "https://example.com/reference.jpg",
    capturedAt: "2026-08-01T00:00:00.000Z",
    status: "inbox",
  };

  const draft = captureToPromptDraft(capture);

  assert.equal(draft.title, "Collected prompt examples");
  assert.equal(draft.sourceText, capture.rawText);
  assert.equal(draft.positive, capture.rawText);
  assert.equal(draft.source, capture.sourceUrl);
  assert.match(draft.note, /reference.jpg/);
  assert.equal(draft.status, "draft");
});

test("restorePromptSourceText replaces the active positive prompt and clears translated drafts", () => {
  const restored = restorePromptSourceText({
    ...toPromptDraft(prompt),
    positive: "整理后的英文提示词",
    positiveZh: "整理后的中文提示词",
    negativeZh: "整理后的中文负向提示词",
    sourceText: "采集的原始提示词",
  });

  assert.equal(restored.positive, "采集的原始提示词");
  assert.equal(restored.positiveZh, undefined);
  assert.equal(restored.negativeZh, undefined);
});

test("composePromptStructure keeps section line breaks and separates negative requirements", () => {
  const structure = {
    ...emptyPromptStructure(),
    subject: "一位年长的陶艺家",
    appearance: "灰白短发\n    靛蓝色工作围裙",
    scene: "安静的陶艺工作室",
    lighting: "左侧窗户的柔和自然光",
    constraints: "不要文字\n  不要水印",
  };

  const composed = composePromptStructure(structure, "image");

  assert.match(composed.positive, /主体：\n一位年长的陶艺家/);
  assert.match(composed.positive, /外观与衣着：\n灰白短发\n靛蓝色工作围裙/);
  assert.doesNotMatch(composed.positive, /不要文字/);
  assert.equal(composed.negative, "不要文字\n不要水印");
});

test("composePromptStructure includes video-only motion and timing sections", () => {
  const composed = composePromptStructure({
    ...emptyPromptStructure(),
    subject: "红色雨伞下的行人",
    subjectMotion: "缓慢转身看向镜头",
    cameraMotion: "镜头稳定向前推进",
    timing: "前两秒静止，随后开始转身",
  }, "video");

  assert.match(composed.positive, /主体运动/);
  assert.match(composed.positive, /镜头运动/);
  assert.match(composed.positive, /时间节奏/);
});

test("composeImage2Prompt uses ordered top-aligned English and Chinese sections", () => {
  const structure = {
    ...emptyImagePromptStructure(),
    useCase: "photorealistic-natural",
    primaryRequest: "A woman waits at a station\n    Full body visible",
    avoid: "No text",
    suggestion: "Keep the full body visible.",
  };

  assert.equal(composeImage2Prompt(structure, "en"), "Use case:\nphotorealistic-natural\n\nPrimary request:\nA woman waits at a station\nFull body visible\n\nAvoid:\nNo text\n\nSuggestion added by Yingzao (optional):\nKeep the full body visible.");
  assert.equal(composeImage2Prompt(structure, "zh"), "用途：\nphotorealistic-natural\n\n核心画面：\nA woman waits at a station\nFull body visible\n\n避免：\nNo text\n\nYingzao 补充建议（可删除）：\nKeep the full body visible.");
});
