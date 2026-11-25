import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import PoseReaderDialog from "@/app/poses/pose-reader-dialog";
import { poseAssetFixture } from "@/lib/test-support/digital-asset-fixtures";
import type { PoseAsset } from "./pose-assets";

Object.defineProperty(globalThis, "self", { configurable: true, value: window });

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test("viewing opens as a carousel and enters review on demand without losing the image or draft", () => {
  let writes = 0;
  let closed = 0;
  globalThis.fetch = async () => { writes++; return Response.json({}); };
  render(<PoseReaderDialog pose={poseAssetFixture({ tags: ["坐姿"] })} onClose={() => { closed++; }} />);
  assert.ok(screen.getByRole("region", { name: "动作图片轮播" }));
  assert.ok(screen.getByText("坐姿"));
  assert.ok(screen.getByText("第 2 / 2 张"));
  assert.equal(screen.queryByRole("button", { name: "双图对比" }), null);
  assert.equal(screen.queryByRole("textbox", { name: "这张图片的备注" }), null);
  fireEvent.click(screen.getByRole("button", { name: "查看下一张动作图片" }));
  assert.ok(screen.getByText("第 1 / 2 张"));
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /原始参考/);
  assert.equal(screen.queryByRole("region", { name: "动作图片轮播" }), null);
  fireEvent.change(screen.getByRole("textbox", { name: "这张图片的备注" }), { target: { value: "保留这张的备注" } });
  fireEvent.click(screen.getByRole("button", { name: "双图对比" }));
  fireEvent.click(screen.getByRole("button", { name: "返回查看" }));
  assert.ok(screen.getByText("第 2 / 2 张"));
  assert.ok(screen.getByText("有未保存的审片记录"));
  fireEvent.click(screen.getByRole("button", { name: "查看下一张动作图片" }));
  assert.ok(screen.getByText("第 1 / 2 张"));
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  assert.equal((screen.getByRole("textbox", { name: "这张图片的备注" }) as HTMLTextAreaElement).value, "保留这张的备注");
  assert.equal(writes, 0);
  fireEvent.click(screen.getByRole("button", { name: "返回查看" }));
  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(closed, 0);
  fireEvent.click(screen.getByRole("button", { name: "关闭动作查看" }));
  assert.ok(screen.getByRole("alertdialog", { name: "离开审片？" }));
});

test("read-only viewing can be dismissed with Escape", () => {
  let closed = 0;
  render(<PoseReaderDialog pose={poseAssetFixture()} onClose={() => { closed++; }} />);
  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(closed, 1);
});

test("folder action reveals the current variant, prevents repeated requests and reports failures", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  let finish!: (response: Response) => void;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Promise<Response>((resolve) => { finish = resolve; });
  };
  render(<PoseReaderDialog pose={poseAssetFixture()} onClose={() => {}} />);
  const button = screen.getByRole("button", { name: "打开图片所在文件夹" }) as HTMLButtonElement;
  fireEvent.click(button);
  assert.equal(button.disabled, true);
  assert.equal(button.textContent, "打开中…");
  fireEvent.click(button);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/pose-assets/pose-1/variants/neutral-standard/reveal-image");
  assert.equal(calls[0].init?.method, "POST");
  assert.equal(calls[0].init?.body, undefined);
  await act(async () => { finish(Response.json({ revealed: true })); });
  assert.equal(button.disabled, false);
  assert.equal(screen.getByRole("status").textContent, "已在 Finder 中显示当前图片");

  fireEvent.keyDown(document, { key: "ArrowRight" });
  assert.equal(screen.queryByRole("status"), null);
  fireEvent.click(button);
  assert.equal(calls[1].url, "/api/pose-assets/pose-1/variants/original/reveal-image");
  await act(async () => { finish(Response.json({ error: "动作图片文件不存在", code: "pose_variant_file_missing" }, { status: 404 })); });
  assert.equal(screen.getByRole("alert").textContent, "动作图片文件不存在");
  assert.equal(button.disabled, false);
});

test("folder action is absent when the pose has no images", () => {
  render(<PoseReaderDialog pose={poseAssetFixture({ variants: [], primaryVariantId: undefined })} onClose={() => {}} />);
  assert.equal(screen.queryByRole("button", { name: "打开图片所在文件夹" }), null);
  assert.equal(screen.queryByRole("button", { name: "审片" }), null);
});

test("comparison pins a baseline while candidates cycle; typing and 100% panning keep the current image", () => {
  const pose = poseAssetFixture();
  pose.variants.push({ ...pose.variants[0], id: "candidate", label: "候选图" });
  render(<PoseReaderDialog pose={pose} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  fireEvent.click(screen.getByRole("button", { name: "双图对比" }));
  assert.match(screen.getByRole("figure", { name: "固定基准图" }).textContent!, /中性人体/);
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /原始参考/);
  fireEvent.keyDown(document, { key: "ArrowRight" });
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /候选图/);
  assert.match(screen.getByRole("figure", { name: "固定基准图" }).textContent!, /中性人体/);
  fireEvent.keyDown(screen.getByRole("textbox", { name: "这张图片的备注" }), { key: "ArrowRight" });
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /候选图/);
  fireEvent.click(screen.getByRole("button", { name: "100% 原图" }));
  assert.equal(document.querySelectorAll('[data-zoom="actual"]').length, 2);
  fireEvent.keyDown(document.querySelector('[data-zoom="actual"]')!, { key: "ArrowRight" });
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /候选图/);
  assert.equal(screen.getByRole("link", { name: /用此动作创建提示词/ }).getAttribute("href"), "/prompts/new?pose=pose-1&variant=candidate");
  fireEvent.click(screen.getByRole("button", { name: "将当前图设为基准" }));
  assert.match(screen.getByRole("figure", { name: "固定基准图" }).textContent!, /候选图/);
  assert.match(screen.getByRole("figure", { name: "当前审片图片" }).textContent!, /中性人体/);
});

test("notes survive image switches and saves; saving another draft advances its revision without changing the primary", async () => {
  const calls: { url: string; body: { status: string; note: string; expectedRevision: number } }[] = [];
  let saved = poseAssetFixture();
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(String(init?.body));
    calls.push({ url: String(url), body });
    const id = String(url).split("/").at(-1);
    saved = { ...saved, revision: saved.revision + 1, variants: saved.variants.map((variant) => variant.id === id ? { ...variant, review: { status: body.status, note: body.note, updatedAt: "now" } } : variant) };
    return Response.json(saved);
  };
  let notified: PoseAsset | undefined;
  render(<PoseReaderDialog pose={saved} onClose={() => {}} onSaved={(pose) => { notified = pose; }} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  const note = () => screen.getByRole("textbox", { name: "这张图片的备注" }) as HTMLTextAreaElement;
  fireEvent.click(screen.getByRole("button", { name: "入选" }));
  fireEvent.change(note(), { target: { value: "主图备注" } });
  fireEvent.keyDown(document, { key: "ArrowRight" });
  fireEvent.click(screen.getByRole("button", { name: "待修" }));
  fireEvent.change(note(), { target: { value: "手指待修" } });
  assert.equal(calls.length, 0);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存审片记录" })); });
  assert.equal(calls[0].url, "/api/pose-assets/pose-1/variants/original");
  assert.equal(calls[0].body.expectedRevision, 1);
  fireEvent.keyDown(document, { key: "ArrowRight" });
  assert.equal(note().value, "主图备注");
  assert.equal(screen.getByRole("button", { name: "入选" }).getAttribute("aria-pressed"), "true");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存审片记录" })); });
  assert.equal(calls[1].body.expectedRevision, 2);
  assert.equal(notified?.primaryVariantId, "neutral-standard");
  cleanup();
  render(<PoseReaderDialog pose={saved} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  assert.equal(note().value, "主图备注");
  assert.equal((screen.getByRole("button", { name: "保存审片记录" }) as HTMLButtonElement).disabled, true);
});

test("conflicts retain a draft and require an explicit decision before replacing a newer review", async () => {
  const initial = poseAssetFixture();
  let savedRevision = 0;
  let requests = 0;
  globalThis.fetch = async (_url, init) => {
    requests++;
    if (requests === 1) return Response.json({ code: "asset_revision_conflict", error: "冲突" }, { status: 409 });
    const latest = { ...initial, revision: 2, variants: initial.variants.map((variant) => variant.id === "neutral-standard" ? { ...variant, review: { status: "selected" as const, note: "另一窗口的备注", updatedAt: "now" } } : variant) };
    if (init?.method === "PATCH") {
      savedRevision = JSON.parse(String(init.body)).expectedRevision;
      return Response.json({ ...latest, revision: 3 });
    }
    return Response.json(latest);
  };
  render(<PoseReaderDialog pose={initial} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  const note = screen.getByRole("textbox", { name: "这张图片的备注" }) as HTMLTextAreaElement;
  fireEvent.change(note, { target: { value: "我的备注" } });
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存审片记录" })); });
  assert.equal(note.value, "我的备注");
  assert.match(screen.getByRole("alert").textContent!, /草稿已保留/);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "载入最新记录并保留草稿" })); });
  assert.equal(note.value, "我的备注");
  assert.match(screen.getByText(/最新记录：/).textContent!, /另一窗口的备注/);
  assert.equal((screen.getByRole("button", { name: "保存审片记录" }) as HTMLButtonElement).disabled, true);
  fireEvent.click(screen.getByRole("button", { name: "保存我的记录…" }));
  assert.equal(requests, 2);
  await act(async () => { fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "保存我的记录" })); });
  assert.equal(savedRevision, 2);
});

test("editable review ignores accidental dismissal and confirms unsaved exit", () => {
  let closed = 0;
  render(<PoseReaderDialog pose={poseAssetFixture()} onClose={() => { closed++; }} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  fireEvent.change(screen.getByRole("textbox", { name: "这张图片的备注" }), { target: { value: "待保存" } });
  fireEvent.keyDown(document, { key: "Escape" });
  assert.equal(closed, 0);
  fireEvent.click(screen.getByRole("button", { name: "关闭动作查看" }));
  assert.equal(closed, 0);
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "取消" }));
  assert.equal((screen.getByRole("textbox", { name: "这张图片的备注" }) as HTMLTextAreaElement).value, "待保存");
  fireEvent.click(screen.getByRole("button", { name: "关闭动作查看" }));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "放弃未保存内容" }));
  assert.equal(closed, 1);
});

test("archived poses display reviews but cannot be reused or edited", () => {
  render(<PoseReaderDialog pose={poseAssetFixture({ status: "archived" })} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "审片" }));
  assert.equal(screen.queryByRole("link", { name: /用此动作创建提示词/ }), null);
  assert.equal((screen.getByRole("button", { name: "保存审片记录" }) as HTMLButtonElement).disabled, true);
  assert.equal(screen.getByRole("textbox").closest("fieldset")?.disabled, true);
});
