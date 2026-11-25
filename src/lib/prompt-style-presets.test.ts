import assert from "node:assert/strict";
import test from "node:test";
import { imageStylePresets, isImageStylePresetApplied, promptPresetLanguage, toggleImageStylePreset } from "./prompt-style-presets";

const editorial = imageStylePresets[0]!;

test("an image style preset adds Image 2 sections without replacing existing content", () => {
  const prompt = "Primary request:\nA woman waiting at a night platform.\n\nStyle/medium:\nnight photography";
  const applied = toggleImageStylePreset(prompt, editorial, "en");

  assert.match(applied, /Primary request:\nA woman waiting at a night platform\./);
  assert.match(applied, /Style\/medium:\nnight photography\neditorial portrait photography, photorealistic, subtle film grain/);
  assert.match(applied, /Composition\/framing:\nvertical composition, 35mm lens, shallow depth of field/);
  assert.equal(isImageStylePresetApplied(applied, editorial, "en"), true);
});

test("toggling an image style preset again only removes that preset's inserted copy", () => {
  const prompt = "用途：\n写实自然摄影\n\n风格与媒介：\n夜景摄影\n\n构图与景别：\n中景";
  const applied = toggleImageStylePreset(prompt, editorial, "zh");
  const removed = toggleImageStylePreset(applied, editorial, "zh");

  assert.equal(removed, prompt);
  assert.equal(isImageStylePresetApplied(removed, editorial, "zh"), false);
});

test("preset language follows the currently edited prompt text", () => {
  assert.equal(promptPresetLanguage("雨夜站台的人像"), "zh");
  assert.equal(promptPresetLanguage("portrait at a rainy platform"), "en");
});

test("an explicit Chinese preset selection stays Chinese for an empty translation", () => {
  const applied = toggleImageStylePreset("", editorial, "zh");

  assert.match(applied, /^风格与媒介：\n编辑肖像摄影、写实摄影、细腻胶片颗粒/);
  assert.match(applied, /构图与景别：\n竖幅构图、35mm 镜头、浅景深/);
  assert.doesNotMatch(applied, /Style\/medium|editorial portrait photography/);
});
