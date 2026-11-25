import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import CombinationsClient from "@/app/prompts/combinations/combinations-client";
import { builtinPromptFragments, referenceImageReminder } from "./prompt-reference-guidance";

Object.defineProperty(globalThis, "self", {configurable:true,value:window});
Object.defineProperty(window, "matchMedia", {configurable:true,value:() => ({matches:false})});
const originalFetch = globalThis.fetch;
const writes: Record<string, unknown>[] = [];
const preview = () => (screen.getByLabelText("完整提示词") as HTMLTextAreaElement).value;
beforeEach(() => {
  window.sessionStorage.clear(); writes.length = 0;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)); writes.push(body);
      return Response.json({...body,id:"saved-reference",revision:1,createdAt:"2026-09-21T00:00:00Z",updatedAt:"2026-09-21T00:00:00Z"});
    }
    return Response.json({combinations:[],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  };
});
afterEach(() => {cleanup(); globalThis.fetch = originalFetch;});

test("reference words have an always-visible advisory and can be saved as a subset", async () => {
  render(<CombinationsClient />);
  await screen.findByLabelText("组合名称");
  fireEvent.click(screen.getByRole("button", {name:"约束"}));
  for (const name of ["保持人物身份","保持主体外观","保持发型","保持服装","动作图仅参考姿态","服饰图仅参考穿搭"]) {
    assert.ok(screen.getByRole("button", {name}));
  }
  fireEvent.click(screen.getByRole("button", {name:"保持发型"}));
  assert.equal(screen.getByRole("note", {name:"参考图提示"}).textContent, referenceImageReminder);
  assert.equal(preview(), "保持人物参考图中的发长、发色与发型。");
  assert.equal(screen.queryByText("选词提醒"), null);
  fireEvent.click(screen.getByRole("button", {name:"选词保存为片段"}));
  const dialog = within(screen.getByRole("dialog"));
  assert.equal(dialog.getByRole("note", {name:"参考图提示"}).textContent, referenceImageReminder);
  fireEvent.change(dialog.getByLabelText("片段名称"), {target:{value:"保持发型片段"}});
  fireEvent.click(dialog.getByRole("button", {name:"保存片段"}));
  await screen.findByRole("button", {name:"加入片段：保持发型片段"});
  assert.deepEqual(writes[0].selections, {constraints:["constraints-6"]});
  fireEvent.click(screen.getByRole("button", {name:"保持发型"}));
  assert.equal(screen.queryByRole("note", {name:"参考图提示"}), null);
  fireEvent.click(screen.getByRole("button", {name:"加入片段：保持发型片段"}));
  assert.ok(screen.getByRole("note", {name:"参考图提示"}));
  assert.equal(preview(), writes[0].text);
});

test("front portrait preset is discoverable, editable, deduplicated and reversible without automatic saving", async () => {
  const first = render(<CombinationsClient />);
  await screen.findByLabelText("组合名称");
  fireEvent.change(screen.getByLabelText("搜索词条"), {target:{value:"正面标准照"}});
  assert.ok(await screen.findByRole("heading", {name:"正面标准照"}));
  const add = screen.getByRole("button", {name:"添加内置片段：正面标准照"});
  fireEvent.click(add); fireEvent.click(add);
  assert.equal(screen.getAllByRole("button", {name:"编辑组合片段：正面标准照"}).length, 1);
  assert.equal(preview(), builtinPromptFragments[0].text);
  assert.ok(screen.getByRole("note", {name:"参考图提示"}));
  assert.equal(writes.length, 0);
  fireEvent.click(screen.getByRole("switch", {name:"启用片段：正面标准照"}));
  assert.equal(preview(), "");
  assert.equal(screen.queryByRole("note", {name:"参考图提示"}), null);
  fireEvent.click(screen.getByRole("switch", {name:"启用片段：正面标准照"}));
  fireEvent.click(screen.getByRole("button", {name:"编辑组合片段：正面标准照"}));
  fireEvent.change(screen.getByLabelText("片段正文"), {target:{value:builtinPromptFragments[0].text + "背景为浅灰色。"}});
  fireEvent.click(screen.getByRole("button", {name:"应用修改"}));
  assert.match(preview(), /背景为浅灰色/);
  assert.ok(!builtinPromptFragments[0].text.includes("浅灰色"));
  first.unmount(); render(<CombinationsClient />);
  await screen.findByText("已恢复本标签页的上次草稿");
  assert.match(preview(), /背景为浅灰色/);
  assert.ok(screen.getByRole("note", {name:"参考图提示"}));
  fireEvent.click(screen.getByRole("button", {name:"移除组合片段：正面标准照"}));
  fireEvent.click(screen.getByRole("button", {name:"移除片段"}));
  assert.equal(preview(), "");
  fireEvent.click(screen.getByRole("button", {name:"撤销"}));
  assert.match(preview(), /背景为浅灰色/);
  fireEvent.change(screen.getByLabelText("组合名称"), {target:{value:"正面照模板"}});
  fireEvent.click(screen.getByRole("button", {name:"保存组合"}));
  await screen.findByText("已保存“正面照模板”");
  assert.equal(writes.length, 1);
  assert.equal((writes[0].blocks as {sourceId:string}[])[0].sourceId, builtinPromptFragments[0].id);
});
