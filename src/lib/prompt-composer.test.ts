import assert from "node:assert/strict";
import { test } from "node:test";
import { composeCombination, emptyCombination, loadCombination, updateCombination, moveBlock, selectionWarnings, parseHandoff, selectionFragment } from "./prompt-composer";
import { validatePromptCombination } from "./prompt-combinations";
import { promptGroups } from "./prompt-vocabulary";
import { vocabularyViews } from "./prompt-vocabulary-display";

test("legacy manual snapshots survive normalization and future selections", () => {
  const legacy = { name:"原组合", selections:{subject:["subject-0"]},custom:"补充",text:"已经手工润色的原文" };
  const loaded = loadCombination(legacy);
  assert.equal(composeCombination(loaded),legacy.text);
  assert.deepEqual(loaded.selections,{});
  const updated = updateCombination(loaded,{selections:{light:["light-3"]}});
  assert.ok(updated.text.includes(legacy.text));
  assert.ok(updated.text.includes("轮廓光"));
  assert.equal(legacy.text,"已经手工润色的原文");
});
test("blocks preserve edits, attribution, order and disabled content through validation", () => {
  const draft = updateCombination(emptyCombination(),{name:"片段组合",custom:"自由补充",blocks:[
    {id:"a",name:"人物",text:"短发",target:"人物 A",enabled:true},
    {id:"b",name:"环境",text:"森林",target:"",enabled:true},
    {id:"c",name:"暂时停用",text:"雨天",target:"",enabled:false},
  ]});
  assert.match(draft.text,/人物 A：\n短发\n\n森林/);
  assert.ok(!draft.text.includes("雨天"));
  const moved = updateCombination(draft,{blocks:moveBlock(draft.blocks!,"b",-1)});
  assert.ok(moved.text.indexOf("森林") < moved.text.indexOf("短发"));
  const valid = validatePromptCombination(moved);
  assert.deepEqual(loadCombination(valid),valid);
  assert.equal(valid.blocks![2].text,"雨天");
  assert.throws(() => validatePromptCombination({...draft,blocks:[draft.blocks![0],draft.blocks![0]]}),/重复/);
});
test("display partitions retain every published option and conflicts remain advisory", () => {
  for (const group of promptGroups) {
    const displayed = vocabularyViews.filter(view => view.id === group.id).flatMap(view => view.options.map(option => option.id));
    assert.deepEqual([...displayed].sort(),group.options.map(option => option.id).sort());
    assert.equal(new Set(displayed).size,displayed.length);
  }
  const draft = updateCombination(emptyCombination(),{name:"多人",selections:{eyelid:["eyelid-0","eyelid-2"]}});
  assert.ok(selectionWarnings(draft.selections).length);
  assert.doesNotThrow(() => validatePromptCombination(draft));
});
test("temporary handoff requires a bounded nonempty snapshot", () => {
  assert.deepEqual(parseHandoff(JSON.stringify({name:"",text:"即时使用"})),{name:"未命名组合",text:"即时使用"});
  assert.throws(() => parseHandoff(null),/失效/);
  assert.throws(() => parseHandoff(JSON.stringify({name:"a",text:""})),/无效/);
});


test("selection fragments retain only selected vocabulary and are independent snapshots", () => {
  const selections = { subject: ["subject-2"], hairLength: ["hairLength-2", "hairLength-3"], light: ["light-0", "light-3"], unknown: ["unknown-0"] };
  const fragment = selectionFragment("  常用片段  ", selections);
  assert.equal(fragment.name, "常用片段");
  assert.equal(fragment.custom, "");
  assert.deepEqual(fragment.blocks, []);
  assert.ok(!fragment.selections.unknown);
  assert.match(fragment.text, /产品/);
  assert.match(fragment.text, /长发，发型为低马尾/);
  assert.deepEqual(loadCombination(validatePromptCombination(fragment)), fragment);
  selections.light.push("light-1");
  assert.deepEqual(fragment.selections.light, ["light-0", "light-3"]);
});

test("warnings detect incompatible dimensions and cross-group requirements", () => {
  const cases: [Record<string, string[]>, RegExp][] = [
    [{hairLength:["hairLength-0","hairLength-2"]}, /发长.*齐耳短发.*长发/],
    [{hairLength:["hairLength-3","hairLength-4"]}, /发型/],
    [{hairLength:["hairLength-5","hairLength-3"]}, /长度可能不足/],
    [{brow:["brow-0","brow-1"]}, /眉形/],
    [{brow:["brow-2","brow-3"]}, /眉毛浓淡/],
    [{nose:["nose-0","nose-1"]}, /鼻梁/],
    [{waist:["waist-2","waist-3"]}, /胯宽/],
    [{makeup:["makeup-0"],foundation:["foundation-0"]}, /素颜与底妆或彩妆/],
    [{makeup:["makeup-0"],browMakeup:["browMakeup-0"]}, /素颜与底妆或彩妆/],
    [{eyeMakeup:["eyeMakeup-0","eyeMakeup-3"]}, /无明显眼妆/],
    [{blush:["blush-4","blush-0"]}, /无明显腮红/],
    [{foundation:["foundation-2","foundation-3"]}, /水光与柔雾哑光/],
    [{lipFinish:["lipFinish-1","lipFinish-2"]}, /哑光与镜面/],
    [{action:["action-1","action-2"]}, /身体状态/],
    [{time:["time-0","time-3"]}, /时间/],
    [{camera:["camera-0","camera-2"]}, /机位高低/],
    [{light:["light-0","light-1"]}, /硬光与柔光/],
    [{palette:["palette-3","palette-4"]}, /黑白画面/],
    [{framing:["framing-0"],constraints:["constraints-4"]}, /特写与完整主体/],
  ];
  for (const [selections, message] of cases) {
    assert.match(selectionWarnings(selections).join("\n"), message);
    assert.doesNotThrow(() => validatePromptCombination(selectionFragment("允许保存", selections)));
  }
});

test("compatible independent dimensions and layered styles do not trigger conflict warnings", () => {
  const selections = {
    hairLength:["hairLength-2","hairLength-3"],brow:["brow-0","brow-2"],
    nose:["nose-1","nose-2"],lip:["lip-1","lip-2"],waist:["waist-0","waist-2"],
    eyeMakeup:["eyeMakeup-1","eyeMakeup-3","eyeMakeup-6"],browMakeup:["browMakeup-0","browMakeup-2"],
    light:["light-0","light-3","light-5"],camera:["camera-0","camera-3"],time:["time-2","time-5"],
    style:["style-0","style-1","style-3"],material:["material-0","material-1"],
  };
  assert.deepEqual(selectionWarnings(selections), []);
  assert.deepEqual(selectionWarnings({makeup:["makeup-0"],eyeMakeup:["eyeMakeup-0"],blush:["blush-4"],lipFinish:["lipFinish-0"]}), []);
  // "No extra text" intentionally allows explicitly requested lettering.
  assert.deepEqual(selectionWarnings({constraints:["constraints-0","constraints-5"]}), ["准确文字：请在补充或片段中填写需要出现的具体文字。"]);
});
