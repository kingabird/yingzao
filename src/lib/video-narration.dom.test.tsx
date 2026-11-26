import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import NarrationWorkspace from "@/app/tools/video-narration/workspace";

Object.defineProperty(globalThis, "self", { configurable: true, value: window });
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; window.localStorage.clear(); });

test("disconnected narration lets the user draft but keeps generation disabled", async () => {
  globalThis.fetch = async () => Response.json({ available: false, jobs: [], profiles: [], error: "Qwen 配音未连接" });
  render(<NarrationWorkspace />);

  await screen.findByText("Qwen 配音未连接");
  fireEvent.change(screen.getByLabelText("口播正文"), { target: { value: "待配音文稿" } });

  assert.equal((screen.getByLabelText("口播正文") as HTMLTextAreaElement).value, "待配音文稿");
  assert.equal((screen.getByRole("button", { name: "生成配音" }) as HTMLButtonElement).disabled, true);
  assert.ok(screen.getByText("还没有配音记录。"));
});

test("voice and tone are submitted, restored with the draft, and reset to the selected preset", async () => {
  window.localStorage.clear();
  const requests: Record<string, unknown>[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "POST") {
      const body = JSON.parse(String(init.body)); requests.push(body);
      return Response.json({ job: { id: `done-${requests.length}`, mode: body.mode, profile: body.profile, speaker: body.speaker, instruction: body.instruction, status: "failed", files: [], createdAt: new Date().toISOString() } });
    }
    return Response.json({ available: true, jobs: [], profiles: [
      { name: "demo", model: "1.7b", speaker: "serena", instruction: "清晰克制", speakers: ["serena", "vivian"] },
      { name: "fast", model: "0.6b", speaker: "vivian", instruction: "", speakers: ["serena", "vivian"] },
    ] });
  };
  const first = render(<NarrationWorkspace />);
  await waitFor(() => assert.equal((screen.getByLabelText("语气") as HTMLTextAreaElement).value, "清晰克制"));
  fireEvent.click(screen.getByRole("combobox", { name: "音色" }));
  fireEvent.click(screen.getByRole("option", { name: "vivian" }));
  fireEvent.change(screen.getByLabelText("语气"), { target: { value: "温柔自然，语速稍慢" } });
  fireEvent.change(screen.getByLabelText("口播正文"), { target: { value: "你好，欢迎来到映造。" } });
  first.unmount();
  render(<NarrationWorkspace />);
  await waitFor(() => assert.equal((screen.getByLabelText("语气") as HTMLTextAreaElement).value, "温柔自然，语速稍慢"));
  assert.match(screen.getByRole("combobox", { name: "音色" }).textContent || "", /vivian/);
  fireEvent.click(screen.getByRole("button", { name: "生成配音" }));
  await waitFor(() => assert.equal(requests.length, 1));
  assert.equal(requests[0].speaker, "vivian");
  assert.equal(requests[0].instruction, "温柔自然，语速稍慢");
  fireEvent.change(screen.getByLabelText("语气"), { target: { value: "" } });
  await waitFor(() => assert.equal((screen.getByRole("button", { name: "生成配音" }) as HTMLButtonElement).disabled, false));
  fireEvent.click(screen.getByRole("button", { name: "生成配音" }));
  await waitFor(() => assert.equal(requests.length, 2));
  assert.equal(requests[1].instruction, "");
  fireEvent.click(screen.getByRole("button", { name: "恢复预设" }));
  assert.equal((screen.getByLabelText("语气") as HTMLTextAreaElement).value, "清晰克制");
  assert.match(screen.getByRole("combobox", { name: "音色" }).textContent || "", /serena/);
  fireEvent.click(screen.getByRole("combobox", { name: "配音预设" }));
  fireEvent.click(screen.getByRole("option", { name: "fast" }));
  assert.equal((screen.getByLabelText("语气") as HTMLTextAreaElement).disabled, true);
  assert.match(screen.getByRole("combobox", { name: "音色" }).textContent || "", /vivian/);
});

test("record deletion requires confirmation, keeps failures retryable and updates the list after success", async () => {
  let attempts = 0;
  let finish: ((response: Response) => void) | undefined;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === "DELETE") {
      attempts += 1;
      if (attempts === 1) return Response.json({ error: "暂时无法删除" }, { status: 500 });
      return new Promise<Response>((resolve) => { finish = resolve; });
    }
    return Response.json({ available: true, profiles: [], jobs: [{ id: "delete-me", mode: "full_track", profile: "demo", status: "failed", files: [], createdAt: new Date().toISOString() }] });
  };
  render(<NarrationWorkspace />);
  const trigger = await screen.findByRole("button", { name: "删除配音记录" });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("alertdialog");
  assert.match(dialog.textContent || "", /音轨、时间轴、生成清单和文稿快照/);
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  assert.equal(attempts, 0);
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole("button", { name: "删除记录及文件" }));
  await screen.findByText(/删除失败：暂时无法删除/);
  assert.equal(attempts, 1);
  const confirm = screen.getByRole("button", { name: "删除记录及文件" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  assert.equal(attempts, 2);
  assert.equal((screen.getByRole("button", { name: "删除中…" }) as HTMLButtonElement).disabled, true);
  assert.equal((screen.getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled, true);
  finish!(Response.json({ deleted: true }));
  await waitFor(() => assert.ok(!screen.queryByRole("alertdialog")));
  assert.equal(screen.queryByRole("button", { name: "删除配音记录" }), null);
  assert.ok(screen.getByRole("heading", { name: "生成记录 0" }));
});



test("clone reference dialog separates reference transcript from target and submits multipart", async () => {
  let payload: FormData | undefined;
  let savedReference = false;
  globalThis.fetch = async (_url, init) => {
    if (String(_url).endsWith("/reference")) {
      if (init?.method === "POST") { savedReference = true; return Response.json({ id: "uploaded", name: "reference.wav", duration: 4 }); }
      return Response.json({ reference: null, references: [] });
    }
    if (init?.method === "POST") { payload = init.body as FormData; return Response.json({ job: { id: "clone", mode: "full_track", profile: "voice-clone", model: "base", status: "failed", files: [], createdAt: new Date().toISOString() } }); }
    return Response.json({ available: true, jobs: [], profiles: [{ name: "voice-clone", model: "base", speaker: "", instruction: "", label: "Base · 音色克隆" }] });
  };
  render(<NarrationWorkspace />);
  fireEvent.click(await screen.findByRole("button", { name: "添加参考音频" }));
  const file = new File(["fixture"], "reference.wav", { type: "audio/wav" });
  fireEvent.change(screen.getByLabelText("参考音频文件"), { target: { files: [file] } });
  fireEvent.change(screen.getByLabelText("参考音频原文"), { target: { value: "这是参考录音原文" } });
  fireEvent.click(screen.getByRole("button", { name: "保存并设为默认" }));
  await waitFor(() => assert.ok(!screen.queryByRole("dialog")) );
  fireEvent.change(screen.getByLabelText("口播正文"), { target: { value: "这是新生成的口播" } });
  fireEvent.click(screen.getByRole("button", { name: "生成配音" }));
  await waitFor(() => assert.ok(payload));
  assert.equal(payload!.get("referenceText"), "这是参考录音原文");
  assert.equal(payload!.get("text"), "这是新生成的口播");
  assert.equal(payload!.get("profile"), "voice-clone");
  assert.ok(payload!.get("reference"));
  assert.equal(savedReference, true);
  assert.ok(!screen.queryByLabelText("语气"));
});


test("saved clone reference loads automatically after reopening the workspace", async () => {
  globalThis.fetch = async (url) => String(url).endsWith("/reference")
    ? Response.json({ reference: { id: "saved", name: "saved.wav", text: "参考原文", audio: btoa("audio fixture") }, references: [{ id: "saved", name: "saved.wav", duration: 4 }] })
    : Response.json({ available: true, jobs: [], profiles: [{ name: "voice-clone", model: "base", speaker: "", instruction: "" }] });
  render(<NarrationWorkspace />);
  await screen.findByText("saved.wav");
  assert.ok(screen.getByText("已保存 1 个音色，当前选择下次自动使用。"));
  fireEvent.change(screen.getByLabelText("口播正文"), { target: { value: "新口播" } });
  assert.equal((screen.getByRole("button", { name: "生成配音" }) as HTMLButtonElement).disabled, false);
  fireEvent.click(screen.getByRole("button", { name: "参考设置" }));
  assert.equal((screen.getByLabelText("参考音频原文") as HTMLTextAreaElement).value, "参考原文");
});

test("uploaded clone voices remain selectable and generation uses the selected audio and transcript", async () => {
  const old = { id: "old", name: "old.wav", text: "原有音色原文", audio: btoa("old audio"), duration: 4 };
  const newer = { id: "new", name: "new.wav", text: "新音色原文", audio: btoa("new audio"), duration: 5 };
  let selected = old;
  let references = [{ id: old.id, name: old.name, duration: old.duration }];
  let selectionCount = 0;
  let releaseSelection: (() => void) | undefined;
  let payload: FormData | undefined;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/reference")) {
      if (init?.method === "POST") {
        selected = newer;
        const summary = { id: newer.id, name: newer.name, duration: newer.duration };
        references = [summary, ...references];
        return Response.json(summary);
      }
      if (init?.method === "PATCH") {
        selectionCount++;
        await new Promise<void>((resolve) => { releaseSelection = resolve; });
        selected = JSON.parse(String(init.body)).id === old.id ? old : newer;
        return Response.json({ reference: selected });
      }
      return Response.json({ reference: selected, references });
    }
    if (init?.method === "POST") { payload = init.body as FormData; return Response.json({ job: { id: "clone", mode: "full_track", profile: "voice-clone", model: "base", status: "failed", files: [], createdAt: new Date().toISOString() } }); }
    return Response.json({ available: true, jobs: [], profiles: [{ name: "voice-clone", model: "base", speaker: "", instruction: "" }] });
  };
  const first = render(<NarrationWorkspace />);
  await screen.findByText("old.wav");
  fireEvent.click(screen.getByRole("button", { name: "参考设置" }));
  fireEvent.change(screen.getByLabelText("参考音频文件"), { target: { files: [new File(["new audio"], "new.wav", { type: "audio/wav" })] } });
  assert.equal((screen.getByLabelText("参考音频原文") as HTMLTextAreaElement).value, "");
  fireEvent.change(screen.getByLabelText("参考音频原文"), { target: { value: newer.text } });
  fireEvent.click(screen.getByRole("button", { name: "保存并设为默认" }));
  await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
  assert.match(screen.getByRole("combobox", { name: "已上传音色" }).textContent || "", /new.wav/);
  fireEvent.change(screen.getByLabelText("口播正文"), { target: { value: "要生成的新口播" } });
  const menu = screen.getByRole("combobox", { name: "已上传音色" });
  fireEvent.click(menu);
  assert.equal(screen.getAllByRole("option").length, 2);
  fireEvent.keyDown(menu, { key: "End" });
  fireEvent.keyDown(menu, { key: "Enter" });
  await waitFor(() => assert.ok(releaseSelection));
  assert.equal((screen.getByRole("button", { name: "生成配音" }) as HTMLButtonElement).disabled, true);
  assert.equal((menu as HTMLButtonElement).disabled, true);
  releaseSelection!();
  await waitFor(() => assert.match(menu.textContent || "", /old.wav/));
  assert.equal(selectionCount, 1);
  fireEvent.click(screen.getByRole("button", { name: "生成配音" }));
  await waitFor(() => assert.ok(payload));
  assert.equal(payload!.get("referenceText"), old.text);
  const submitted = payload!.get("reference") as File;
  assert.equal(submitted.name, old.name);
  assert.equal(await submitted.text(), "old audio");
  first.unmount();
  render(<NarrationWorkspace />);
  await screen.findByText("old.wav");
  fireEvent.click(screen.getByRole("button", { name: "参考设置" }));
  assert.equal((screen.getByLabelText("参考音频原文") as HTMLTextAreaElement).value, old.text);
});

test("failed clone voice changes preserve the current selection and upload form", async () => {
  const reference = { id: "old", name: "old.wav", text: "旧原文", audio: btoa("old audio"), duration: 4 };
  let uploads = 0;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/reference")) {
      if (init?.method === "PATCH") return Response.json({ error: "音色切换失败" }, { status: 500 });
      if (init?.method === "POST") { uploads++; return Response.json({ error: "保存失败" }, { status: 500 }); }
      return Response.json({ reference, references: [reference, { id: "new", name: "new.wav", duration: 4 }] });
    }
    return Response.json({ available: true, jobs: [], profiles: [{ name: "voice-clone", model: "base", speaker: "", instruction: "" }] });
  };
  render(<NarrationWorkspace />);
  await screen.findByText("old.wav");
  fireEvent.click(screen.getByRole("combobox", { name: "已上传音色" }));
  fireEvent.click(screen.getByRole("option", { name: "new.wav" }));
  await screen.findByRole("alert");
  assert.match(screen.getByRole("combobox", { name: "已上传音色" }).textContent || "", /old.wav/);
  fireEvent.click(screen.getByRole("button", { name: "参考设置" }));
  fireEvent.click(screen.getByRole("button", { name: "保存并设为默认" }));
  assert.equal(uploads, 0);
  fireEvent.click(screen.getByRole("button", { name: "参考设置" }));
  fireEvent.change(screen.getByLabelText("参考音频文件"), { target: { files: [new File(["new audio"], "new.wav", { type: "audio/wav" })] } });
  fireEvent.change(screen.getByLabelText("参考音频原文"), { target: { value: "待保存原文" } });
  fireEvent.click(screen.getByRole("button", { name: "保存并设为默认" }));
  await screen.findByText("保存失败");
  assert.equal((screen.getByLabelText("参考音频原文") as HTMLTextAreaElement).value, "待保存原文");
  assert.ok(within(screen.getByRole("dialog")).getByText("new.wav"));
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  assert.match(screen.getByRole("combobox", { name: "已上传音色" }).textContent || "", /old.wav/);
});

test("removed preset drafts retain copy without applying obsolete voice settings", async () => {
  window.localStorage.setItem("yingzao:narration-draft:v1", JSON.stringify({ text: "保留这段文稿", mode: "full_track", profile: "removed-preset", speaker: "old", instruction: "旧的声音描述" }));
  globalThis.fetch = async () => Response.json({ available: true, jobs: [], profiles: [{ name: "demo", model: "1.7b", speaker: "serena", instruction: "自然", speakers: ["serena"] }] });
  render(<NarrationWorkspace />);
  await waitFor(() => assert.equal((screen.getByLabelText("口播正文") as HTMLTextAreaElement).value, "保留这段文稿"));
  assert.equal((screen.getByLabelText("语气") as HTMLTextAreaElement).value, "自然");
  assert.match(screen.getByRole("combobox", { name: "配音预设" }).textContent || "", /demo/);
});
