import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CombinationsClient from "@/app/prompts/combinations/combinations-client";
import { builtinPromptFragments } from "./prompt-reference-guidance";
import { composerDraftKey } from "./prompt-composer";
Object.defineProperty(globalThis, "self", { configurable: true, value: window });
const originalFetch = globalThis.fetch;
Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false }) });
beforeEach(() => { window.sessionStorage.clear(); });
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });
const resultText = () => (screen.getByLabelText("完整提示词") as HTMLTextAreaElement).value;
const savedItem = { id:"saved",name:"暖光", selections:{},custom:"",text:"柔和逆光",revision:1,createdAt:"2026-09-20T00:00:00Z",updatedAt:"2026-09-20T00:00:00Z" };

test("HTTP domain without randomUUID supports fragment insertion and whole-text conversion", async t => {
  const crypto = globalThis.crypto;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto")!;
  t.after(() => Object.defineProperty(globalThis, "crypto", descriptor));
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: { getRandomValues: crypto.getRandomValues.bind(crypto) } });
  globalThis.fetch = async () => Response.json({combinations:[savedItem],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button", {name:"加入片段：暖光"}));
  fireEvent.click(screen.getByRole("button", {name:"约束"}));
  fireEvent.click(await screen.findByRole("button", {name:"添加内置片段：正面标准照"}));
  fireEvent.click(screen.getByRole("button", {name:"添加自定义片段"}));
  fireEvent.change(screen.getByLabelText("片段正文"), {target:{value:"保留手写内容"}});
  fireEvent.click(screen.getByRole("button", {name:"加入组合"}));
  const before = resultText();
  assert.match(before, /柔和逆光/);
  assert.match(before, /正面平视/);
  assert.match(before, /保留手写内容/);
  const stored = JSON.parse(window.sessionStorage.getItem(composerDraftKey)!);
  assert.equal(stored.draft.blocks.length, 3);
  assert.equal(new Set(stored.draft.blocks.map((block: {id:string}) => block.id)).size, 3);
  fireEvent.click(screen.getByRole("button", {name:"整段自由编辑"}));
  fireEvent.click(screen.getByRole("button", {name:"保留正文并转换"}));
  assert.equal((screen.getByLabelText("片段正文") as HTMLTextAreaElement).value, before);
  fireEvent.click(screen.getByRole("button", {name:"应用修改"}));
  assert.equal(resultText(), before);
});

test("old generated drafts restore natural sentences with editable choices and undo", async () => {
  const writes: string[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method && init.method !== "GET") writes.push(init.method);
    return Response.json({combinations:[],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  };
  window.sessionStorage.setItem(composerDraftKey, JSON.stringify({selected:null,draft:{
    name:"旧草稿", selections:{hairLength:["hairLength-2"],hairTexture:["hairTexture-2"],hairColor:["hairColor-2"]},
    custom:"保留手写补充", blocks:[], text:"长发；头发蓬松卷曲；浅棕色头发。\n\n保留手写补充",
  }}));
  render(<CombinationsClient />);
  await screen.findByText("已恢复本标签页的上次草稿");
  assert.equal(resultText(), "浅棕色长发，蓬松卷曲。\n\n保留手写补充");
  fireEvent.click(screen.getByRole("button", {name:"人物"}));
  assert.equal(screen.getByRole("button", {name:"长发"}).getAttribute("aria-pressed"), "true");
  fireEvent.click(screen.getByRole("button", {name:"浅棕"}));
  assert.equal(resultText(), "长发，蓬松卷曲。\n\n保留手写补充");
  fireEvent.click(screen.getByRole("button", {name:"撤销"}));
  assert.equal(resultText(), "浅棕色长发，蓬松卷曲。\n\n保留手写补充");
  assert.deepEqual(writes, []);
});

test("free writing and selected options stay synchronized, persist and save", async () => {
  const posted: Record<string,unknown>[] = [];
  globalThis.fetch = async (_url,init) => {
    if (init?.method === "POST") { const body = JSON.parse(String(init.body)); posted.push(body); return Response.json({...savedItem,...body}); }
    return Response.json({combinations:[],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  };
  const first = render(<CombinationsClient />);
  await screen.findByLabelText("组合名称");
  fireEvent.click(screen.getByRole("button",{name:"保存组合"}));
  assert.match(screen.getByRole("alert").textContent ?? "", /请先填写组合名称/);
  fireEvent.change(screen.getByLabelText("组合名称"),{target:{value:"海报"}});
  fireEvent.click(screen.getByText("补充描述"));
  fireEvent.change(screen.getByLabelText("自定义补充"),{target:{value:"保留文字 Morning"}});
  fireEvent.click(screen.getByRole("button",{name:"产品"}));
  assert.match(resultText(),/产品/); assert.match(resultText(),/Morning/);
  assert.ok(window.sessionStorage.getItem(composerDraftKey));
  first.unmount(); render(<CombinationsClient />);
  await screen.findByText("已恢复本标签页的上次草稿");
  assert.match(resultText(),/Morning/);
  fireEvent.click(screen.getByRole("button",{name:"保存组合"}));
  await screen.findByText("已保存“海报”");
  assert.equal(posted.length,1);
  assert.match(String(posted[0].text),/Morning/);
  assert.equal((screen.getByRole("button",{name:"用于新提示词 →"}) as HTMLButtonElement).disabled,false);
});

test("whole-text editing converts without loss, selection adds, undo restores", async () => {
  globalThis.fetch = async () => Response.json({combinations:[],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />); await screen.findByLabelText("自定义补充");
  fireEvent.click(screen.getByText("补充描述"));
  fireEvent.change(screen.getByLabelText("自定义补充"),{target:{value:"保留原文"}});
  fireEvent.click(screen.getByRole("button",{name:"整段自由编辑"}));
  fireEvent.click(screen.getByRole("button",{name:"保留正文并转换"}));
  assert.equal(resultText(),"保留原文");
  fireEvent.change(screen.getByLabelText("片段正文"),{target:{value:"手工修改后的原文"}});
  fireEvent.click(screen.getByRole("button",{name:"应用修改"}));
  fireEvent.click(screen.getByRole("button",{name:"产品"}));
  assert.match(resultText(),/手工修改后的原文/); assert.match(resultText(),/产品/);
  fireEvent.click(screen.getByRole("button",{name:"撤销"}));
  assert.equal(resultText(),"手工修改后的原文");
});

test("saved blocks can be disabled and removed with undo; duplicate insertion is avoided", async () => {
  globalThis.fetch = async () => Response.json({combinations:[savedItem],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />); await screen.findByRole("button",{name:"加入片段：暖光"});
  fireEvent.click(screen.getByRole("button",{name:"加入片段：暖光"}));
  fireEvent.click(screen.getByRole("button",{name:"加入片段：暖光"}));
  assert.equal(screen.getAllByRole("button",{name:"编辑组合片段：暖光"}).length,1);
  assert.equal(screen.queryAllByLabelText("片段正文").length,0);
  fireEvent.click(screen.getByRole("switch",{name:"启用片段：暖光"})); assert.equal(resultText(),"");
  fireEvent.click(screen.getByRole("switch",{name:"启用片段：暖光"})); assert.equal(resultText(),"柔和逆光");
  fireEvent.click(screen.getByRole("button",{name:"移除组合片段：暖光"}));
  assert.ok(screen.getByRole("alertdialog",{name:"移除这个片段？"}));
  assert.equal(resultText(),"柔和逆光");
  fireEvent.click(screen.getByRole("button",{name:"取消"}));
  assert.equal(resultText(),"柔和逆光");
  await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"),"移除组合片段：暖光"));
  fireEvent.click(screen.getByRole("button",{name:"移除组合片段：暖光"}));
  fireEvent.click(screen.getByRole("button",{name:"移除片段"})); assert.equal(resultText(),"");
  await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"),"添加自定义片段"));
  fireEvent.click(screen.getByRole("button",{name:"撤销"})); assert.equal(resultText(),"柔和逆光");
});

test("internal navigation is guarded and loading uses a fresh server record", async () => {
  let reads = 0;
  globalThis.fetch = async url => String(url).endsWith("/saved") ? (reads++,Response.json({...savedItem,text:"服务器最新版",revision:2})) : Response.json({combinations:[savedItem],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />); await screen.findByRole("button",{name:"载入组合：暖光"});
  fireEvent.click(screen.getByText("补充描述"));
  fireEvent.change(screen.getByLabelText("自定义补充"),{target:{value:"未保存"}});
  fireEvent.click(screen.getByRole("link",{name:"返回提示词资料室"}));
  assert.ok(screen.getByRole("alertdialog"));
  fireEvent.click(screen.getByRole("button",{name:"取消"}));
  assert.equal(resultText(),"未保存");
  fireEvent.click(screen.getByRole("button",{name:"载入组合：暖光"}));
  fireEvent.click(screen.getByRole("button",{name:"放弃修改并切换"}));
  await waitFor(() => assert.equal(resultText(),"服务器最新版"));
  assert.equal(reads,1);
});


test("save a subset as a reusable fragment without changing the working combination", async () => {
  const posted: Record<string, unknown>[] = [];
  let rejectSave = true;
  globalThis.fetch = async (url, init) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)); posted.push(body);
      return rejectSave ? Response.json({error:"已有同名组合，请更换名称",code:"combination_invalid"},{status:409}) : Response.json({...savedItem,...body,id:"fragment"});
    }
    return String(url).endsWith("/saved") ? Response.json(savedItem) : Response.json({combinations:[savedItem],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  };
  render(<CombinationsClient />);
  await screen.findByRole("button",{name:"载入组合：暖光"});
  assert.equal((screen.getByRole("button",{name:"选词保存为片段"}) as HTMLButtonElement).disabled,true);
  fireEvent.click(screen.getByRole("button",{name:"载入组合：暖光"}));
  await waitFor(() => assert.equal(resultText(),"柔和逆光"));
  fireEvent.click(screen.getByText("补充描述"));
  fireEvent.change(screen.getByLabelText("自定义补充"),{target:{value:"不应保存到片段的补充"}});
  fireEvent.click(screen.getByRole("button",{name:"单人"}));
  fireEvent.click(screen.getByRole("button",{name:"产品"}));
  const before = resultText();
  const storedBefore = window.sessionStorage.getItem(composerDraftKey);
  fireEvent.click(screen.getByRole("button",{name:"选词保存为片段"}));
  let dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button",{name:"片段词条：主体类型 · 单人"}));
  fireEvent.click(dialog.getByRole("button",{name:"保存片段"}));
  assert.match(dialog.getByRole("alert").textContent ?? "",/请填写片段名称/);
  fireEvent.change(dialog.getByLabelText("片段名称"),{target:{value:"产品片段"}});
  fireEvent.click(dialog.getByRole("button",{name:"保存片段"}));
  await dialog.findByText("已有同名组合，请更换名称");
  assert.equal((dialog.getByLabelText("片段名称") as HTMLInputElement).value,"产品片段");
  assert.equal(resultText(),before);
  rejectSave = false;
  fireEvent.change(dialog.getByLabelText("片段名称"),{target:{value:"独立产品片段"}});
  fireEvent.click(dialog.getByRole("button",{name:"保存片段"}));
  await screen.findByText("已保存片段“独立产品片段”，可从“我的组合”作为片段加入");
  assert.equal(screen.queryByRole("dialog"),null);
  assert.deepEqual(posted[1].selections,{subject:["subject-2"]});
  assert.equal(posted[1].custom,""); assert.deepEqual(posted[1].blocks,[]);
  assert.ok(!String(posted[1].text).includes("柔和逆光"));
  assert.equal(resultText(),before);
  assert.equal(window.sessionStorage.getItem(composerDraftKey),storedBefore);
  assert.equal((screen.getByLabelText("组合名称") as HTMLInputElement).value,"暖光");
  assert.ok(screen.getByRole("button",{name:"保存修改"}));
  fireEvent.click(screen.getByRole("button",{name:"加入片段：独立产品片段"}));
  assert.ok(resultText().includes(String(posted[1].text)));
  // Reopening starts with all current selected words; cancelling writes nothing.
  fireEvent.click(screen.getByRole("button",{name:"选词保存为片段"}));
  dialog = within(screen.getByRole("dialog"));
  assert.equal(dialog.getByRole("button",{name:"片段词条：主体类型 · 单人"}).getAttribute("aria-pressed"),"true");
  fireEvent.click(dialog.getByRole("button",{name:"清空选择"}));
  assert.equal((dialog.getByRole("button",{name:"保存片段"}) as HTMLButtonElement).disabled,true);
  fireEvent.click(dialog.getByRole("button",{name:"取消"}));
  assert.equal(posted.length,2);
});

test("conflict reminders update as terms change and do not block fragment saving", async () => {
  let posted = false;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "POST") { posted = true; return Response.json({...savedItem,...JSON.parse(String(init.body))}); }
    return Response.json({combinations:[],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  };
  render(<CombinationsClient />); await screen.findByLabelText("组合名称");
  fireEvent.click(screen.getByRole("button",{name:"人物"}));
  fireEvent.click(screen.getByRole("button",{name:"长发"}));
  fireEvent.click(screen.getByRole("button",{name:"低马尾"}));
  assert.equal(screen.queryByText(/发长：/),null);
  fireEvent.click(screen.getByRole("button",{name:"齐耳短发"}));
  assert.ok(screen.getByText(/发长：.*齐耳短发.*长发/));
  fireEvent.click(screen.getByRole("button",{name:"选词保存为片段"}));
  const dialog = within(screen.getByRole("dialog"));
  assert.ok(dialog.getByText(/发长：/));
  fireEvent.change(dialog.getByLabelText("片段名称"),{target:{value:"保留备选"}});
  fireEvent.click(dialog.getByRole("button",{name:"保存片段"}));
  await waitFor(() => assert.ok(posted));
  await waitFor(() => assert.equal(screen.queryByRole("dialog"),null));
  fireEvent.click(screen.getByRole("button",{name:"齐耳短发"}));
  assert.equal(screen.queryByText(/发长：/),null);
  assert.equal(screen.queryByText(/冲突检查仅针对当前已选词条/),null);
});


test("result panel prioritizes preview and reveals editing and management on demand", async () => {
  globalThis.fetch = async url => String(url).endsWith("/saved") ? Response.json(savedItem) : Response.json({combinations:[savedItem],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />);
  await screen.findByLabelText("组合名称");
  const preview = screen.getByLabelText("完整提示词");
  const custom = screen.getByLabelText("自定义补充");
  assert.ok(preview.compareDocumentPosition(custom) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(custom.closest("details")?.open,false);
  fireEvent.click(screen.getByText("补充描述"));
  assert.equal(custom.closest("details")?.open,true);
  fireEvent.click(screen.getByText("补充描述"));
  fireEvent.click(screen.getByRole("button",{name:"载入组合：暖光"}));
  await waitFor(() => assert.equal(resultText(),"柔和逆光"));
  assert.equal(screen.getByText("更多操作").closest("details")?.open,false);
  fireEvent.click(screen.getByText("更多操作"));
  assert.ok(screen.getByRole("button",{name:"另存为"}));
  fireEvent.click(screen.getByRole("button",{name:"删除组合"}));
  assert.ok(screen.getByRole("alertdialog"));
  fireEvent.click(screen.getByRole("button",{name:"取消"}));
  fireEvent.click(screen.getByRole("button",{name:"添加自定义片段"}));
  const dialog = within(screen.getByRole("dialog",{name:"添加组合片段"}));
  assert.equal(dialog.getByText("更多设置").closest("details")?.open,false);
  fireEvent.change(dialog.getByLabelText("片段正文"),{target:{value:"新内容"}});
  assert.equal(resultText(),"柔和逆光");
  fireEvent.click(dialog.getByRole("button",{name:"加入组合"}));
  assert.match(resultText(),/新内容/);
  assert.equal(screen.queryAllByLabelText("片段正文").length,0);
});

test("block dialog stages content, attribution and order together; cancel and undo preserve snapshots", async () => {
  const second = {...savedItem,id:"second",name:"场景",text:"安静街道"};
  globalThis.fetch = async () => Response.json({combinations:[savedItem,second],fragments:builtinPromptFragments.map(item => ({...item,revision:0}))});
  render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button",{name:"加入片段：暖光"}));
  fireEvent.click(screen.getByRole("button",{name:"加入片段：场景"}));
  const before = resultText();
  const storedBefore = window.sessionStorage.getItem(composerDraftKey);
  fireEvent.click(screen.getByRole("button",{name:"编辑组合片段：场景"}));
  let dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("片段正文"),{target:{value:"树影街道"}});
  fireEvent.click(dialog.getByText("更多设置"));
  fireEvent.change(dialog.getByLabelText("归属（可选）"),{target:{value:"背景"}});
  fireEvent.click(dialog.getByRole("button",{name:"上移"}));
  assert.equal(resultText(),before);
  fireEvent.keyDown(dialog.getByLabelText("片段正文"),{key:"Escape"});
  assert.ok(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button",{name:"取消"}));
  assert.equal(window.sessionStorage.getItem(composerDraftKey),storedBefore);
  await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"),"编辑组合片段：场景"));
  fireEvent.click(screen.getByRole("button",{name:"编辑组合片段：场景"}));
  dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("片段正文"),{target:{value:"树影街道"}});
  fireEvent.click(dialog.getByText("更多设置"));
  fireEvent.change(dialog.getByLabelText("归属（可选）"),{target:{value:"背景"}});
  fireEvent.click(dialog.getByRole("button",{name:"上移"}));
  fireEvent.click(dialog.getByRole("button",{name:"应用修改"}));
  const updated = JSON.parse(window.sessionStorage.getItem(composerDraftKey)!);
  assert.deepEqual(updated.draft.blocks.map((block:{sourceId:string}) => block.sourceId),["second","saved"]);
  assert.equal(updated.draft.blocks[0].target,"背景");
  assert.ok(resultText().indexOf("树影街道") < resultText().indexOf("柔和逆光"));
  fireEvent.click(screen.getByRole("button",{name:"撤销"}));
  assert.equal(resultText(),before);
  fireEvent.click(screen.getByRole("button",{name:"添加自定义片段"}));
  dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("片段正文"),{target:{value:"取消的新内容"}});
  fireEvent.click(dialog.getByRole("button",{name:"取消"}));
  assert.equal(screen.getAllByRole("switch",{name:/^启用片段：/}).length,2);
  assert.equal(resultText(),before);
});
