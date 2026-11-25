import assert from "node:assert/strict";
import test from "node:test";
import type { CapturePromptOrganization } from "./capture-prompt-organizer";
import * as captureImport from "./capture-import";
import {
  CaptureImportPartialError,
  importCaptureAsPrompt,
  type CaptureImportDependencies,
} from "./capture-import";
import type { Capture } from "./captures";
import type { Prompt, PromptInput } from "./prompts";
import { emptyImagePromptStructure, emptyPromptStructure } from "./prompt-structure";

const captureFixture: Capture = {
  id: "capture-1",
  kind: "text",
  rawText: "雨夜街道\n镜头缓慢跟随行人\n不要文字",
  sourceTitle: "不应使用的网页标题",
  sourceUrl: "https://example.com/prompt",
  imageUrl: "",
  capturedAt: "2026-08-01T00:00:00.000Z",
  status: "inbox",
};

const organizationFixture: CapturePromptOrganization = {
  title: "雨夜街头跟拍",
  mediaType: "video",
  category: "城市氛围",
  tags: ["夜景", "街道"],
  imageStructure: emptyImagePromptStructure(),
  translation: { positive: "", negative: "" },
  structure: {
    ...emptyPromptStructure(),
    subject: "一位行人",
    scene: "雨夜街道",
    cameraMotion: "镜头缓慢跟随行人",
    constraints: "不要文字",
  },
};

const imageCaptureFixture: Capture = {
  ...captureFixture,
  id: "image-capture-1",
  rawText: "A woman waits at a rainy station at night.",
};

const imageOrganizationFixture: CapturePromptOrganization = {
  title: "雨夜站台人像",
  mediaType: "image",
  category: "时尚人像",
  tags: ["雨夜", "站台"],
  imageStructure: {
    ...emptyImagePromptStructure(),
    useCase: "photorealistic-natural",
    primaryRequest: "A woman waits at a rainy station at night.",
    compositionFraming: "Full-body vertical portrait, subject in the right third.",
    avoid: "No text or watermark.",
    suggestion: "Keep the full body visible.",
  },
  structure: emptyPromptStructure(),
  translation: {
    positive: "用途：\n写实自然摄影\n\n核心画面：\n一位女性在雨夜站台等候。\n\nYingzao 补充建议（可删除）：\n保持全身入镜。",
    negative: "",
  },
};

const promptFixture: Prompt = {
  id: "prompt-1",
  captureId: captureFixture.id,
  isFavorite: false,
  title: organizationFixture.title,
  category: organizationFixture.category,
  tags: organizationFixture.tags,
  status: "draft",
  mediaType: "video",
  model: "Seedance",
  parameters: { aspectRatio: "16:9", styleHint: "电影感" },
  generation: { kind: "video", mode: "text-to-video", settings: { durationSec: 5, fps: 24, resolution: "1080p", referenceAssetIds: [] } },
  positive: "主体：\n一位行人\n\n场景与环境：\n雨夜街道\n\n镜头运动：\n镜头缓慢跟随行人",
  negative: "不要文字",
  sourceText: captureFixture.rawText,
  source: captureFixture.sourceUrl,
  note: "",
  example: { kind: "gradient", theme: "ember", caption: "未关联生成结果" },
  results: [],
  projectIds: [],
  createdAt: "2026-08-01T00:01:00.000Z",
  updatedAt: "2026-08-01T00:01:00.000Z",
  versions: [],
};

function fakeDependencies(overrides: Partial<CaptureImportDependencies> = {}): CaptureImportDependencies {
  return {
    getCapture: async () => captureFixture,
    getPrompt: async () => undefined,
    findPromptByCaptureId: async () => undefined,
    readPromptLibrary: async () => ({ prompts: [] }),
    organize: async () => organizationFixture,
    extractFormatMetadata: async () => ({
      title: organizationFixture.title,
      mediaType: organizationFixture.mediaType,
      category: organizationFixture.category,
      tags: organizationFixture.tags,
      translation: organizationFixture.translation,
    }),
    createPrompt: async () => promptFixture,
    linkCaptureAssetsToPrompt: async () => 0,
    deleteCapture: async () => true,
    ...overrides,
  };
}

test("import creates one complete draft and links its capture", async () => {
  let organizationInput: { sourceText: string; categories: string[]; tags: string[] } | undefined;
  let createdInput: PromptInput | undefined;
  let linkedAssetPromptId = "";
  let deletedCaptureId = "";
  const dependencies = fakeDependencies({
    readPromptLibrary: async () => ({ prompts: [{ ...promptFixture, category: "城市氛围", tags: ["夜景", "街道", "霓虹"] }] }),
    organize: async (input) => { organizationInput = input; return organizationFixture; },
    createPrompt: async (input) => { createdInput = input; return promptFixture; },
    linkCaptureAssetsToPrompt: async (_captureId, promptId) => { linkedAssetPromptId = promptId; return 2; },
    deleteCapture: async (captureId) => { deletedCaptureId = captureId; return true; },
  });

  const result = await importCaptureAsPrompt(captureFixture.id, undefined, dependencies);

  assert.equal(result.reused, false);
  assert.equal(result.prompt.id, promptFixture.id);
  assert.deepEqual(organizationInput, { sourceText: captureFixture.rawText, categories: ["城市氛围"], tags: ["夜景", "街道", "霓虹"], model: "gpt-5.6-terra", reasoningEffort: "medium" });
  assert.equal(createdInput?.captureId, captureFixture.id);
  assert.equal(createdInput?.sourceText, captureFixture.rawText);
  assert.equal(createdInput?.source, captureFixture.sourceUrl);
  assert.equal(createdInput?.status, "draft");
  assert.equal(createdInput?.mediaType, "video");
  assert.equal(createdInput?.negative, "不要文字");
  assert.equal(linkedAssetPromptId, promptFixture.id);
  assert.equal(deletedCaptureId, captureFixture.id);
});

test("English capture import saves the generated Chinese prompt pair", async () => {
  let createdInput: PromptInput | undefined;
  const translatedOrganization = {
    ...organizationFixture,
    translation: { positive: "主体：\n一位行人", negative: "不要文字" },
  };
  await importCaptureAsPrompt(captureFixture.id, undefined, fakeDependencies({
    organize: async () => translatedOrganization as CapturePromptOrganization,
    createPrompt: async (input) => { createdInput = input; return promptFixture; },
  }));

  assert.equal(createdInput?.positiveZh, "主体：\n一位行人");
  assert.equal(createdInput?.negativeZh, "不要文字");
});

test("image import stores the Image 2 positive text, Chinese translation, and no negative prompt", async () => {
  let createdInput: PromptInput | undefined;
  await importCaptureAsPrompt(imageCaptureFixture.id, undefined, fakeDependencies({
    getCapture: async () => imageCaptureFixture,
    organize: async () => imageOrganizationFixture,
    createPrompt: async (input) => { createdInput = input; return { ...promptFixture, mediaType: "image" }; },
  }));

  assert.match(createdInput?.positive ?? "", /^Use case:\nphotorealistic-natural/);
  assert.match(createdInput?.positive ?? "", /\n\nSuggestion added by Yingzao \(optional\):\nKeep the full body visible\./);
  assert.equal(createdInput?.positiveZh, imageOrganizationFixture.translation.positive);
  assert.equal(createdInput?.negative, "");
  assert.equal(createdInput?.negativeZh, "");
  assert.equal(createdInput?.sourceText, imageCaptureFixture.rawText);
});

test("existing prompt provenance links assets then deletes the capture without Codex", async () => {
  let organizes = 0;
  let links = 0;
  const result = await importCaptureAsPrompt(captureFixture.id, undefined, fakeDependencies({
    findPromptByCaptureId: async () => promptFixture,
    organize: async () => { organizes += 1; return organizationFixture; },
    deleteCapture: async () => { links += 1; return true; },
  }));

  assert.equal(result.reused, true);
  assert.equal(result.prompt.id, promptFixture.id);
  assert.equal(organizes, 0);
  assert.equal(links, 1);
});

test("an already linked capture returns its prompt without Codex", async () => {
  let organizes = 0;
  let assetLinks = 0;
  const result = await importCaptureAsPrompt(captureFixture.id, undefined, fakeDependencies({
    getCapture: async () => ({ ...captureFixture, status: "converted", promptId: promptFixture.id }),
    getPrompt: async () => promptFixture,
    organize: async () => { organizes += 1; return organizationFixture; },
    linkCaptureAssetsToPrompt: async () => { assetLinks += 1; return 1; },
  }));

  assert.equal(result.reused, true);
  assert.equal(organizes, 0);
  assert.equal(assetLinks, 1);
});

test("asset link failure reports the prompt for recovery without another Codex call", async () => {
  let organizes = 0;
  await assert.rejects(importCaptureAsPrompt(captureFixture.id, undefined, fakeDependencies({
    organize: async () => { organizes += 1; return organizationFixture; },
    linkCaptureAssetsToPrompt: async () => { throw new Error("asset link failed"); },
  })), (error: unknown) => error instanceof CaptureImportPartialError && error.promptId === promptFixture.id);
  assert.equal(organizes, 1);
});

test("parallel imports share one in-flight task", async () => {
  let creates = 0;
  const dependencies = fakeDependencies({
    createPrompt: async () => { creates += 1; return promptFixture; },
  });
  const [first, second] = await Promise.all([
    importCaptureAsPrompt(captureFixture.id, undefined, dependencies),
    importCaptureAsPrompt(captureFixture.id, undefined, dependencies),
  ]);

  assert.equal(first.prompt.id, second.prompt.id);
  assert.equal(creates, 1);
});

test("Codex failure leaves prompt creation and capture linking untouched", async () => {
  let creates = 0;
  let links = 0;
  const dependencies = fakeDependencies({
    organize: async () => { throw new Error("CLI failed"); },
    createPrompt: async () => { creates += 1; return promptFixture; },
    deleteCapture: async () => { links += 1; return true; },
  });

  await assert.rejects(importCaptureAsPrompt(captureFixture.id, undefined, dependencies), /CLI failed/);
  assert.deepEqual([creates, links], [0, 0]);
});

test("link failure reports the created prompt for recovery", async () => {
  const dependencies = fakeDependencies({
    deleteCapture: async () => { throw new Error("link failed"); },
  });

  await assert.rejects(
    importCaptureAsPrompt(captureFixture.id, undefined, dependencies),
    (error: unknown) => error instanceof CaptureImportPartialError && error.promptId === promptFixture.id,
  );
});

test("textless or inconsistent converted captures are rejected before Codex", async () => {
  let organizes = 0;
  const dependencies = fakeDependencies({ organize: async () => { organizes += 1; return organizationFixture; } });

  await assert.rejects(importCaptureAsPrompt("missing", undefined, fakeDependencies({ getCapture: async () => undefined })), /没有找到/);
  await assert.rejects(importCaptureAsPrompt(captureFixture.id, undefined, { ...dependencies, getCapture: async () => ({ ...captureFixture, rawText: "" }) }), /没有可整理的文字/);
  await assert.rejects(importCaptureAsPrompt(captureFixture.id, undefined, { ...dependencies, getCapture: async () => ({ ...captureFixture, status: "converted" }) }), /状态异常/);
  assert.equal(organizes, 0);
});

test("format import saves the formatted source without calling the structured organizer", async () => {
  const formatImport = (captureImport as Record<string, unknown>).importFormattedCaptureAsPrompt;
  assert.equal(typeof formatImport, "function");

  let createdInput: PromptInput | undefined;
  let structuredOrganizes = 0;
  const dependencies = {
    ...fakeDependencies({
    organize: async () => { structuredOrganizes += 1; return organizationFixture; },
    createPrompt: async (input) => { createdInput = input; return promptFixture; },
    }),
    extractFormatMetadata: async () => ({
      title: "雨夜街头跟拍",
      mediaType: "video" as const,
      category: "城市氛围",
      tags: ["夜景", "街道"],
      translation: { positive: "雨夜街道", negative: "" },
    }),
  } as CaptureImportDependencies & Record<string, unknown>;
  const result = await (formatImport as (captureId: string, signal: AbortSignal | undefined, dependencies: CaptureImportDependencies) => Promise<{ prompt: Prompt }>)(captureFixture.id, undefined, dependencies);

  assert.equal(result.prompt.id, promptFixture.id);
  assert.equal(createdInput?.positive, captureFixture.rawText);
  assert.equal(createdInput?.negative, "");
  assert.equal(createdInput?.positiveZh, "雨夜街道");
  assert.equal(structuredOrganizes, 0);
});
