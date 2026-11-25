import assert from "node:assert/strict";
import { test } from "node:test";
import { promptGroups, type PromptBlock } from "./prompt-vocabulary";
import { vocabularyViews } from "./prompt-vocabulary-display";
import { builtinPromptFragments, requiresReferenceImages } from "./prompt-reference-guidance";
import { emptyCombination, loadCombination, selectionFragment, updateCombination } from "./prompt-composer";
import { validatePromptCombination } from "./prompt-combinations";

test("reference controls keep published constraint IDs and descriptions compatible", () => {
  const constraints = promptGroups.find(group => group.id === "constraints")!;
  assert.deepEqual(constraints.options.slice(0, 6).map(option => [option.id, option.text]), [
    ["constraints-0", "不添加未指定的文字、标志或水印"],
    ["constraints-1", "保持指定参考人物的身份与五官比例一致"],
    ["constraints-2", "保持参考主体的关键外形与配色一致"],
    ["constraints-3", "人物肢体、关节、支撑与接触关系自然合理"],
    ["constraints-4", "主体关键部位完整入镜，避免意外裁切"],
    ["constraints-5", "需要呈现的文字严格按用户指定内容逐字保留"],
  ]);
  const views = vocabularyViews.filter(view => view.id === "constraints");
  assert.deepEqual(views.map(view => view.category), ["参考图与一致性", "参考图与一致性", "通用约束"]);
  assert.deepEqual(views.flatMap(view => view.options.map(option => option.id)).sort(), constraints.options.map(option => option.id).sort());
  for (const option of constraints.options) {
    const fragment = selectionFragment("约束片段", {constraints:[option.id]});
    assert.deepEqual(loadCombination(validatePromptCombination(fragment)), fragment);
    assert.equal(requiresReferenceImages(fragment.selections), [1,2,6,7,8,9].includes(Number(option.id.split("-")[1])));
  }
});

test("new constraints are independent and reference roles do not infer faces or clothing", () => {
  assert.equal(selectionFragment("发型", {constraints:["constraints-6"]}).text, "保持人物参考图中的发长、发色与发型。");
  assert.equal(selectionFragment("服装", {constraints:["constraints-7"]}).text, "保持指定服装参考图中的服装款式、颜色、材质和穿着关系。");
  const roles = selectionFragment("参考职责", {constraints:["constraints-8","constraints-9"]});
  assert.match(roles.text, /动作参考图只提供动作、身体朝向和支撑关系，不使用其中的人物长相与服装/);
  assert.match(roles.text, /服饰参考图只提供服装款式、颜色、材质和穿着关系，不使用其中的人物身份/);
  assert.deepEqual(roles.selections, {constraints:["constraints-8","constraints-9"]});
});

test("built-in fragment is an independent editable snapshot and reference hint follows enabled content", () => {
  const preset = builtinPromptFragments[0];
  const originalText = preset.text;
  const block: PromptBlock = {id:"block-1",name:preset.name,text:preset.text,sourceId:preset.id,target:"",enabled:true};
  const draft = updateCombination(emptyCombination(), {name:"组合",blocks:[block]});
  assert.equal(draft.text, originalText);
  assert.deepEqual(loadCombination(validatePromptCombination(draft)), draft);
  assert.equal(requiresReferenceImages({}, draft.blocks), true);
  assert.equal(requiresReferenceImages({}, [{...block,enabled:false}]), false);
  assert.equal(requiresReferenceImages({}, [{...block,text:"完全改成与参考图无关的文字"}]), false);
  assert.equal(requiresReferenceImages({}, [{...block,sourceId:undefined,name:"已另存",text:selectionFragment("身份",{constraints:["constraints-1"]}).text}]), true);
  assert.equal(requiresReferenceImages({}, []), false);
  assert.equal(builtinPromptFragments[0].text, originalText);
});
