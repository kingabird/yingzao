import assert from "node:assert/strict";
import test from "node:test";
import type { Asset } from "./assets";
import type { Prompt } from "./prompts";
import * as promptClientStateModule from "./prompt-client-state";
import {
  applyPromptMediaType,
  createBlankPromptDraft,
  loadedPromptClientState,
  mergeUploadedSourceAssets,
} from "./prompt-client-state";

const prompt = {
  id: "prompt-1",
  title: "动作组",
  category: "人物",
  tags: [],
  status: "published",
  mediaType: "image",
  parameters: {},
  generation: { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } },
  positive: "portrait",
  positiveZh: "人像",
  negative: "",
  isFavorite: false,
  sourceText: "",
  source: "",
  note: "",
  example: { kind: "gradient", theme: "ember", caption: "" },
  results: [
    { id: "old", kind: "image", url: "/old.png", createdAt: "2026-08-18T00:00:00.000Z" },
    { id: "latest", kind: "image", url: "/latest.png", createdAt: "2026-08-19T00:00:00.000Z" },
  ],
  projectIds: [],
  createdAt: "2026-08-18T00:00:00.000Z",
  updatedAt: "2026-08-19T00:00:00.000Z",
  versions: [],
} as Prompt;

const assets = [
  { id: "failed", status: "failed", createdAt: "2026-08-19T03:00:00.000Z" },
  { id: "older", status: "ready", createdAt: "2026-08-19T01:00:00.000Z" },
  { id: "newer", status: "ready", createdAt: "2026-08-19T02:00:00.000Z" },
] as Asset[];

test("blank prompt state keeps the existing unsaved defaults", () => {
  const draft = createBlankPromptDraft();

  assert.equal(draft.title, "未命名提示词");
  assert.equal(draft.mediaType, "image");
  assert.equal(draft.status, "draft");
  assert.deepEqual(draft.results, []);
  assert.deepEqual(draft.projectIds, []);
});

test("switching media type replaces incompatible generation settings and model", () => {
  const draft = { ...createBlankPromptDraft(), model: "image-model" };

  const video = applyPromptMediaType(draft, "video");

  assert.equal(video.mediaType, "video");
  assert.equal(video.model, undefined);
  assert.deepEqual(video.generation, {
    kind: "video",
    mode: "text-to-video",
    settings: { durationSec: 5, fps: 24, resolution: "1080p", referenceAssetIds: [] },
  });
  assert.equal(draft.model, "image-model");
});

test("loaded state selects latest generated result and newest ready source asset", () => {
  const state = loadedPromptClientState(prompt, assets);

  assert.equal(state.activeResultId, "latest");
  assert.equal(state.activeSourceAssetId, "newer");
  assert.deepEqual(state.sourceAssets.map((asset) => asset.id), ["newer", "older"]);
  assert.equal(state.previewMode, "generated");
  assert.equal(state.promptLanguage, "zh");
  assert.notEqual(state.draft, prompt);
});

test("uploaded source assets become newest active items without mutating current assets", () => {
  const current = assets.slice(1);
  const uploaded = [{ id: "upload-1", status: "ready", createdAt: "2026-08-19T04:00:00.000Z" }] as Asset[];

  const next = mergeUploadedSourceAssets(current, uploaded);

  assert.equal(next.activeSourceAssetId, "upload-1");
  assert.deepEqual(next.sourceAssets.map((asset) => asset.id), ["upload-1", "newer", "older"]);
  assert.deepEqual(current.map((asset) => asset.id), ["older", "newer"]);
});

test("tag input preserves Chinese composition text while deriving comma-separated tags", () => {
  const updatePromptTagsInput = Reflect.get(promptClientStateModule, "updatePromptTagsInput") as unknown;
  assert.equal(typeof updatePromptTagsInput, "function");

  const next = (updatePromptTagsInput as (value: string) => unknown)("人像， 时尚  ");

  assert.deepEqual(next, {
    value: "人像， 时尚  ",
    tags: ["人像", " 时尚  "],
  });
});
