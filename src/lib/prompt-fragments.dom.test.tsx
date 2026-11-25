import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CombinationsClient from "@/app/prompts/combinations/combinations-client";
import { builtinPromptFragments, type PromptFragment } from "./prompt-reference-guidance";

Object.defineProperty(globalThis, "self", { configurable: true, value: window });
Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false }) });
const originalFetch = globalThis.fetch;
let saved: PromptFragment[];
let writes: number;
let rejectSave: boolean;
beforeEach(() => {
  window.sessionStorage.clear(); writes = 0; rejectSave = false;
  saved = builtinPromptFragments.map(item => ({ ...item, revision: 0 }));
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes("prompt-fragments")) return Response.json({ combinations: [] });
    if (init?.method === "POST") {
      writes++;
      if (rejectSave) return Response.json({ error: "已有同名常用片段，请换一个名称" }, { status: 409 });
      const item = { ...JSON.parse(String(init.body)), id: "user:00000000-0000-4000-8000-000000000001", revision: 1 };
      saved.push(item);
      return Response.json(item, { status: 201 });
    }
    if (init?.method === "PUT") {
      writes++;
      if (rejectSave) return Response.json({ error: "此片段已在其他页面修改", code: "fragment_error" }, { status: 409 });
      const input = JSON.parse(String(init.body));
      const item = { ...saved.find(item => item.id === input.id), ...input, revision: input.revision + 1 };
      saved = saved.map(current => current.id === item.id ? item : current);
      return Response.json(item);
    }
    return Response.json({ fragments: saved });
  };
});
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });
const preview = () => (screen.getByLabelText("完整提示词") as HTMLTextAreaElement).value;
async function openEditor(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `编辑常用片段：${name}` }));
  return within(await screen.findByRole("dialog", { name: "编辑常用片段" }));
}

test("each common fragment can be edited; save persists while existing blocks remain snapshots", async () => {
  const first = render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button", { name: "约束" }));
  fireEvent.click(await screen.findByRole("button", { name: "添加内置片段：系列独立姿态" }));
  const original = preview();
  assert.ok(original.includes("不沿用上一张"));
  const dialog = await openEditor("系列独立姿态");
  fireEvent.change(dialog.getByLabelText("片段名称"), { target: { value: "逐张独立姿态" } });
  fireEvent.change(dialog.getByLabelText("片段正文"), { target: { value: "仅继承人物身份，按本张要求安排动作。" } });
  fireEvent.click(dialog.getByRole("button", { name: "保存修改" }));
  await screen.findByRole("button", { name: "编辑常用片段：逐张独立姿态" });
  assert.equal(preview(), original);
  assert.equal(writes, 1);
  fireEvent.click(screen.getByRole("button", { name: "添加内置片段：逐张独立姿态" }));
  assert.ok(preview().includes("仅继承人物身份，按本张要求安排动作。"));
  first.unmount(); render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button", { name: "约束" }));
  const reopened = await openEditor("逐张独立姿态");
  assert.equal((reopened.getByLabelText("片段正文") as HTMLTextAreaElement).value, "仅继承人物身份，按本张要求安排动作。");
  fireEvent.click(reopened.getByRole("button", { name: "取消" }));
  fireEvent.change(screen.getByLabelText("搜索词条"), { target: { value: "常用片段" } });
  assert.equal(screen.getAllByRole("button", { name: /^编辑常用片段：/ }).length, builtinPromptFragments.length);
});

test("cancel does not write; stale-save errors preserve text and reopening fetches the latest version", async () => {
  render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button", { name: "约束" }));
  let dialog = await openEditor("面部质感克制");
  fireEvent.change(dialog.getByLabelText("片段正文"), { target: { value: "取消的文字" } });
  fireEvent.keyDown(dialog.getByLabelText("片段正文"), { key: "Escape" });
  assert.ok(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  assert.equal(writes, 0);
  await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "编辑常用片段：面部质感克制"));
  dialog = await openEditor("面部质感克制");
  rejectSave = true;
  fireEvent.change(dialog.getByLabelText("片段正文"), { target: { value: "保留我的修改" } });
  fireEvent.click(dialog.getByRole("button", { name: "保存修改" }));
  await dialog.findByRole("alert");
  assert.equal((dialog.getByLabelText("片段正文") as HTMLTextAreaElement).value, "保留我的修改");
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  saved = saved.map(item => item.name === "面部质感克制" ? { ...item, text: "其他页面的新内容", revision: 2 } : item);
  dialog = await openEditor("面部质感克制");
  assert.equal((dialog.getByLabelText("片段正文") as HTMLTextAreaElement).value, "其他页面的新内容");
});

test("load failures show retry and do not substitute stale defaults", async () => {
  const workingFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => String(url).includes("prompt-fragments") ? Response.json({ error: "片段暂时不可读", code: "fragment_read_failed" }, { status: 500 }) : workingFetch(url, init);
  render(<CombinationsClient />);
  fireEvent.click(await screen.findByRole("button", { name: "约束" }));
  await screen.findByText("片段暂时不可读");
  assert.equal(screen.queryAllByRole("button", { name: /^添加内置片段：/ }).length, 0);
  globalThis.fetch = workingFetch;
  fireEvent.click(screen.getByRole("button", { name: "重新读取常用片段" }));
  assert.ok(await screen.findByRole("button", { name: "编辑常用片段：面部质感克制" }));
});


test("new common fragment cancels safely, preserves failed input, and can be reused after reload", async () => {
  const first = render(<CombinationsClient />);
  const trigger = await screen.findByRole("button", { name: "＋ 新增常用片段" });
  await waitFor(() => assert.equal((trigger as HTMLButtonElement).disabled, false));
  fireEvent.click(trigger);
  let dialog = within(screen.getByRole("dialog", { name: "新增常用片段" }));
  assert.equal((dialog.getByLabelText("片段分类") as HTMLSelectElement).value, "主体");
  fireEvent.change(dialog.getByLabelText("片段名称"), { target: { value: "取消的片段" } });
  fireEvent.keyDown(dialog.getByLabelText("片段名称"), { key: "Escape" });
  assert.ok(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  assert.equal(writes, 0);
  await waitFor(() => assert.ok(document.activeElement === trigger));
  fireEvent.click(trigger);
  dialog = within(screen.getByRole("dialog", { name: "新增常用片段" }));
  fireEvent.change(dialog.getByLabelText("片段名称"), { target: { value: "窗边光线" } });
  fireEvent.change(dialog.getByLabelText("片段分类"), { target: { value: "光线与色彩" } });
  fireEvent.change(dialog.getByLabelText("片段正文"), { target: { value: "柔和的窗边光线。" } });
  rejectSave = true;
  fireEvent.click(dialog.getByRole("button", { name: "保存片段" }));
  await dialog.findByRole("alert");
  assert.equal((dialog.getByLabelText("片段正文") as HTMLTextAreaElement).value, "柔和的窗边光线。");
  rejectSave = false;
  fireEvent.click(dialog.getByRole("button", { name: "保存片段" }));
  fireEvent.click(await screen.findByRole("button", { name: "添加常用片段：窗边光线" }));
  assert.equal(preview(), "柔和的窗边光线。");
  first.unmount(); render(<CombinationsClient />);
  fireEvent.change(await screen.findByLabelText("搜索词条"), { target: { value: "窗边光线" } });
  const editor = await openEditor("窗边光线");
  assert.equal((editor.getByLabelText("片段分类") as HTMLSelectElement).value, "光线与色彩");
  fireEvent.change(editor.getByLabelText("片段正文"), { target: { value: "修改后的光线。" } });
  fireEvent.click(editor.getByRole("button", { name: "保存修改" }));
  await waitFor(() => assert.ok(screen.queryByRole("dialog") === null));
  assert.equal(preview(), "柔和的窗边光线。");
  assert.equal(saved.at(-1)?.text, "修改后的光线。");
});
