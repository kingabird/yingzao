import assert from "node:assert/strict";
import { test } from "node:test";
import { composePromptDescription, composeLegacyPromptDescription, promptGroups, promptSections, type PromptCombinationInput, type PromptSelections } from "./prompt-vocabulary";
import { composePromptSentences } from "./prompt-sentences";
import { composeCombination, loadCombination, selectionFragment, updateCombination } from "./prompt-composer";

const portrait: PromptSelections = {
  background: ["background-2"], age: ["age-0"], presentation: ["presentation-0"], mood: ["mood-4"],
  face: ["face-0"], cheekbone: ["cheekbone-1"], nose: ["nose-1"], makeup: ["makeup-2"],
  hairLength: ["hairLength-2"], hairTexture: ["hairTexture-2"], hairColor: ["hairColor-2"], build: ["build-0"],
};
const portraitText = "年轻成年东亚女性，气质明朗有活力。椭圆脸，面部轮廓流畅，颧骨清晰。鼻梁挺直。自然清淡的妆容。浅棕色长发，蓬松卷曲。体型纤细轻盈。";

test("portrait dimensions become natural sentences without adding count, expression or setting", () => {
  assert.equal(composePromptDescription(portrait, ""), portraitText);
  assert.equal(selectionFragment("人物", portrait).text, portraitText);
  assert.equal(composePromptDescription({ mood: ["mood-4"] }, ""), "气质明朗有活力。");
  assert.equal(composePromptDescription({ presentation: ["presentation-2"] }, ""), "中性外观。");
  assert.equal(composePromptDescription({ age: ["age-2"], presentation: ["presentation-2"] }, ""), "中年人物，中性外观。");
  assert.equal(composePromptDescription({}, ""), "");
});

test("partial hair dimensions and compatible styling retain only what was selected", () => {
  const cases: [PromptSelections, string][] = [
    [{hairColor:["hairColor-2"]}, "浅棕色头发。"],
    [{hairTexture:["hairTexture-2"]}, "头发蓬松卷曲。"],
    [{hairLength:["hairLength-3"]}, "发型为低马尾。"],
    [{hairLength:["hairLength-2","hairLength-3"],hairColor:["hairColor-2"]}, "浅棕色长发，发型为低马尾。"],
    [{hairLength:["hairLength-0"],hairColor:["hairColor-4"]}, "灰白色齐耳短发。"],
    [{hairLength:["hairLength-5"],hairColor:["hairColor-0"]}, "剃短发，黑色头发。"],
  ];
  for (const [selection, expected] of cases) assert.equal(composePromptDescription(selection, ""), expected);
});

test("cross-category modules have stable order, skip empty modules and preserve custom prose", () => {
  const selections = {
    material:["material-0"], palette:["palette-2"], camera:["camera-0"], scene:["scene-1"],
    subject:["subject-2"], time:["time-1","time-5"], constraints:["constraints-0"],
  };
  assert.equal(composePromptDescription(selections, "  自由补充：A；B\n保持原来的换行！  "), [
    "以产品为视觉中心，准确呈现产品外观。",
    "场景为咖啡馆内部。时间为午后，雨后地面湿润，有自然反光。",
    "平视机位，透视自然。",
    "克制的低饱和色彩。",
    "真实金属反射与表面细节。",
    "不添加未指定的文字、标志或水印。",
    "自由补充：A；B\n保持原来的换行！",
  ].join("\n\n"));
  assert.equal(composePromptDescription({outfit:["outfit-0","outfit-1"],gaze:["gaze-2"]}, ""),
    "服饰为衬衫、西装。嘴角轻轻上扬，面部肌肉放松。");
});

test("conflicting selections are not silently removed or replaced", () => {
  const selection = {
    background:["background-0","background-2"], age:["age-0","age-3"], presentation:["presentation-0","presentation-1"],
    hairLength:["hairLength-0","hairLength-2","hairLength-3"], hairColor:["hairColor-0","hairColor-2"],
    makeup:["makeup-0","makeup-4"],
  };
  const original = structuredClone(selection);
  const text = composePromptDescription(selection, "");
  for (const group of promptGroups) for (const option of group.options.filter(option => selection[group.id as keyof typeof selection]?.includes(option.id))) {
    assert.ok(text.includes(option.text), option.id);
  }
  assert.deepEqual(selection, original);
});

test("unknown IDs are ignored and newly added groups fall back to their own text", () => {
  assert.equal(composePromptDescription({unknown:["unknown-0"],hairLength:["unknown"]}, ""), "");
  const groups = [...promptGroups, {id:"accessory",label:"配饰",section:"人物",options:[{id:"accessory-0",label:"围巾",text:"佩戴围巾"}]}];
  assert.equal(composePromptSentences(groups, promptSections, {accessory:["accessory-0"]}).join(""), "佩戴围巾。");
  for (const group of promptGroups) for (const option of group.options) {
    const text = composePromptDescription({[group.id]:[option.id]}, "");
    assert.ok(text.length > 1 && !/undefined|null|[，；]。/.test(text), option.id);
  }
});

test("legacy automatic snapshots retain editable selections while stored and handwritten text stay intact", () => {
  const input: PromptCombinationInput = {
    name:"旧组合", selections:portrait, custom:"手写补充；不修改。",
    blocks:[{id:"a",name:"片段",text:"手写片段\n保留换行。",enabled:true,target:"背景"},
      {id:"b",name:"隐藏片段",text:"未启用内容",enabled:false,target:""}], text:"",
  };
  input.text = composeCombination(input, composeLegacyPromptDescription);
  const snapshot = structuredClone(input);
  const loaded = loadCombination(input);
  assert.deepEqual(input, snapshot);
  assert.deepEqual(loaded.selections, portrait);
  assert.deepEqual(loaded.blocks, input.blocks);
  assert.equal(loaded.custom, input.custom);
  assert.equal(loaded.text, `${portraitText}\n\n${input.custom}\n\n背景：\n手写片段\n保留换行。`);
  assert.deepEqual(loadCombination(loaded), loaded);
  const edited = updateCombination(loaded, {selections:{...loaded.selections, hairColor:["hairColor-0"]}});
  assert.match(edited.text, /黑色长发/);
  assert.ok(!edited.text.includes("浅棕色"));
  const manual = {...input, text:input.text.replace("东亚人物", "我写的独特人物")};
  const protectedText = loadCombination(manual);
  assert.deepEqual(protectedText.selections, {});
  assert.equal(composeCombination(protectedText), manual.text);
});
