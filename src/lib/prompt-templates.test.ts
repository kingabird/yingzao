import assert from "node:assert/strict";
import { test } from "node:test";
import { composeTemplatePrompt, createTemplatePromptDraft, promptTemplates } from "./prompt-templates";
import { validatePromptInput } from "./prompts";

test("template composition omits blank fields, placeholders, and fields from other templates", () => {
  const text = composeTemplatePrompt(promptTemplates[0], { subject: "  白色陶瓷杯  ", scene: "  ", material: "不属于此模板", constraints: "杯身文字：Morning", aspectRatio: "3:4" });
  assert.equal(text, "主体与画面目标：\n白色陶瓷杯\n\n必要约束：\n杯身文字：Morning\n\n画幅比例：\n3:4");
});

test("each template produces an independent image draft compatible with prompt storage", () => {
  for (const template of promptTemplates) {
    const values = { title: " 测试草稿 ", subject: "测试主体", aspectRatio: "3:4", references: "图1只控制身份" };
    const draft = createTemplatePromptDraft(template, values);
    assert.equal(draft.title, "测试草稿");
    assert.equal(draft.mediaType, "image");
    assert.equal(draft.status, "draft");
    assert.equal(draft.parameters.aspectRatio, "3:4");
    assert.equal(draft.positiveZh, undefined);
    assert.equal(draft.sourceText, "");
    assert.deepEqual(draft.results, []);
    assert.deepEqual(draft.generation, { kind: "image", mode: "generate", settings: { count: 1, referenceAssets: [] } });
    assert.doesNotThrow(() => validatePromptInput(draft));
    values.subject = "后续修改";
    assert.ok(!draft.positive?.includes("后续修改"));
  }
});

test("required subject prevents empty prompts and title falls back without imposing a ratio", () => {
  assert.throws(() => createTemplatePromptDraft(promptTemplates[0], { subject: " " }), /填写主体/);
  const draft = createTemplatePromptDraft(promptTemplates[0], { subject: "陶瓷杯\n第二行" });
  assert.equal(draft.title, "陶瓷杯");
  assert.deepEqual(draft.parameters, {});
});
