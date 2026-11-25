import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PromptDetailClient from "@/app/prompts/prompt-detail-client";
import { usePromptDetail } from "@/app/prompts/use-prompt-detail";
import { createBlankPromptDraft } from "./prompt-client-state";
import type { Prompt } from "./prompts";

const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });
const prompt: Prompt = { ...createBlankPromptDraft(), id: "prompt", title: "saved title", positive: "saved text", sourceText: "collected original", createdAt: "2026-10-02T00:00:00Z", updatedAt: "2026-10-02T00:00:00Z", versions: [] };
function mockApi(mutate: (url: string, init: RequestInit) => Promise<Response>) {
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (init.method && init.method !== "GET") return mutate(url, init);
    if (url === "/api/prompts/prompt") return Response.json(prompt);
    if (url === "/api/prompts/prompt/assets") return Response.json({ assets: [] });
    if (url === "/api/pose-assets") return Response.json({ poses: [] });
    if (url === "/api/articles") return Response.json({ articles: [] });
    throw new Error(`Unexpected read ${url}`);
  };
}

test("prompt header edits reach the editor save action through the narrowed view models", async () => {
  const writes: object[] = [];
  mockApi(async (_url, init) => {
    const input = JSON.parse(String(init.body)); writes.push(input);
    return Response.json({ ...prompt, ...input });
  });
  render(<PromptDetailClient promptId="prompt" />);
  const title = await screen.findByRole("textbox", { name: "提示词标题" });
  await waitFor(() => assert.equal((title as HTMLInputElement).disabled, false));
  const user = userEvent.setup();
  await user.clear(title);
  await user.type(title, "edited title");
  assert.equal(writes.length, 0);
  await user.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => assert.equal(writes.length, 1));
  assert.equal((writes[0] as Prompt).title, "edited title");
  assert.equal((writes[0] as Prompt).positive, "saved text");
});

test("article association and favorite updates preserve an unsaved prompt draft", async () => {
  mockApi(async (url, init) => Response.json(url.endsWith("article-link") ? { ...prompt, articleId: "article" } : { ...prompt, ...JSON.parse(String(init.body)) }));
  const { result } = renderHook(() => usePromptDetail({ promptId: "prompt" }));
  await waitFor(() => assert.equal(result.current.header.loading, false));
  act(() => result.current.editor.setDraft(current => ({ ...current, positive: "unsaved text" })));
  await act(async () => { await result.current.editor.linkArticle("article"); });
  await act(async () => { await result.current.header.toggleFavorite(); });
  assert.equal(result.current.editor.draft.positive, "unsaved text");
  assert.equal(result.current.editor.draft.articleId, "article");
  assert.equal(result.current.editor.draft.isFavorite, true);
});

test("restoring source text requires confirmation and only changes the draft", async () => {
  let writes = 0;
  mockApi(async () => { writes++; return Response.json(prompt); });
  render(<PromptDetailClient promptId="prompt" />);
  const title = await screen.findByRole("textbox", { name: "提示词标题" });
  await waitFor(() => assert.equal((title as HTMLInputElement).disabled, false));
  const user = userEvent.setup();
  await user.click(screen.getByText("更多", { selector: "span" }));
  const restore = screen.getByRole("button", { name: "恢复为正向提示词" });
  const positive = screen.getByRole("textbox", { name: "正向提示词" }) as HTMLTextAreaElement;
  await user.click(restore);
  assert.ok(screen.getByRole("alertdialog", { name: "恢复采集原文？" }));
  assert.equal(positive.value, "saved text");
  await user.click(screen.getByRole("button", { name: "取消" }));
  assert.equal(positive.value, "saved text");
  await user.click(restore);
  await user.click(screen.getByRole("button", { name: "恢复原文" }));
  assert.equal(positive.value, "collected original");
  assert.equal(writes, 0);
  await waitFor(() => assert.ok(document.activeElement === restore));
});

test("partial result uploads keep successful media and unsaved text after a later file fails", async () => {
  const uploaded = { id: "image", kind: "image" as const, file: { fileName: "image.png", mimeType: "image/png", byteSize: 1 }, createdAt: prompt.createdAt };
  let writes = 0;
  mockApi(async () => ++writes === 1 ? Response.json({ result: uploaded, prompt: { ...prompt, results: [uploaded] } }) : Response.json({ error: "disk unavailable", code: "upload_failed" }, { status: 500 }));
  const { result } = renderHook(() => usePromptDetail({ promptId: "prompt" }));
  await waitFor(() => assert.equal(result.current.header.loading, false));
  act(() => {
    result.current.editor.setDraft(current => ({ ...current, positive: "unsaved text" }));
    result.current.preview.openUpload("generated");
  });
  await act(async () => {
    const response = await result.current.dialogs.uploadPromptImages([new File(["a"], "a.png"), new File(["b"], "b.png")]);
    assert.equal(response.success, false);
    assert.match(response.error || "", /已成功上传 1 张/);
  });
  assert.equal(result.current.editor.draft.positive, "unsaved text");
  assert.equal(result.current.preview.activeResult?.id, "image");
  assert.equal(result.current.dialogs.uploadingImage, false);
});

test("prompt dialogs are mutually exclusive and cancelling does not write", async () => {
  let writes = 0;
  mockApi(async () => { writes++; return Response.json(prompt); });
  const { result } = renderHook(() => usePromptDetail({}));
  await act(async () => {});
  act(() => result.current.preview.openUpload("source"));
  assert.equal(result.current.dialogs.uploadDialogOpen, true);
  act(() => result.current.editor.setPosePickerOpen(true));
  assert.equal(result.current.dialogs.uploadDialogOpen, false);
  assert.equal(result.current.dialogs.posePicker.posePickerOpen, true);
  act(() => result.current.header.setConfirmationTarget("prompt"));
  assert.equal(result.current.dialogs.posePicker.posePickerOpen, false);
  act(() => result.current.dialogs.setConfirmationTarget(null));
  assert.equal(result.current.dialogs.confirmationTarget, null);
  assert.equal(writes, 0);
});
