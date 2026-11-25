import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { savePromptCombination, listPromptCombinations, getPromptCombination, deletePromptCombination, validatePromptCombination } from "./prompt-combinations";
import { promptGroups, togglePromptOption, composePromptDescription } from "./prompt-vocabulary";

test("arbitrary categories and multiple options compose with custom text", () => {
  const selections: Record<string,string[]> = {};
  for (const group of promptGroups) selections[group.id] = group.options.slice(0,2).map(option => option.id);
  const text = composePromptDescription(selections,"自定义：保留杯身文字");
  for (const group of promptGroups) for (const option of group.options.slice(0,2)) {
    // Time is now phrased as a sentence rather than the old "清晨场景" tag.
    assert.ok(text.includes(group.id === "time" ? `时间为${option.label}` : option.text), option.id);
  }
  assert.ok(text.includes("自定义：保留杯身文字"));
  const group = promptGroups[0];
  const toggled = togglePromptOption(selections,group.id,group.options[0].id);
  assert.equal(toggled[group.id].length,1);
  assert.equal(selections[group.id].length,2);
  assert.equal(composePromptDescription({},"任意主题"),"任意主题");
});

test("combinations persist snapshots, reject stale writes, and serialize concurrent creates", async () => {
  const dir = await mkdtemp(join(tmpdir(),"yingzao-combinations-"));
  const storagePath = join(dir,"library.json");
  try {
    assert.deepEqual(await listPromptCombinations(storagePath),[]);
    await assert.rejects(access(storagePath));
    const input = { name:"场景", selections:{}, custom:"", text:"海边逆光，自定义正文" };
    const first = await savePromptCombination(input,{storagePath});
    const snapshot = first.text;
    const updated = await savePromptCombination({...input,text:"更新正文"},{storagePath,id:first.id,revision:1});
    assert.equal(updated.revision,2);
    assert.equal(first.text,snapshot);
    await assert.rejects(savePromptCombination(input,{storagePath,id:first.id,revision:1}),/其他页面更新/);
    await assert.rejects(deletePromptCombination(first.id,1,storagePath),/已更新/);
    await assert.rejects(savePromptCombination(input,{storagePath}),/同名/);
    await Promise.all(["产品","建筑","任意内容"].map(name => savePromptCombination({...input,name},{storagePath})));
    assert.equal((await listPromptCombinations(storagePath)).length,4);
    assert.equal((await getPromptCombination(first.id,storagePath)).text,"更新正文");
    await deletePromptCombination(first.id,2,storagePath);
    await assert.rejects(getPromptCombination(first.id,storagePath),/不存在/);
    assert.equal((await listPromptCombinations(storagePath)).length,3);
  } finally { await rm(dir,{recursive:true,force:true}); }
});

test("invalid vocabulary and empty snapshots are rejected", () => {
  const input = { name:"自由组合",selections:{},custom:"",text:"仅自定义也可保存" };
  assert.deepEqual(validatePromptCombination(input),input);
  assert.throws(() => validatePromptCombination({...input,selections:{missing:["bad"]}}),/无效/);
  assert.throws(() => validatePromptCombination({...input,text:" "}),/不能为空/);
});
