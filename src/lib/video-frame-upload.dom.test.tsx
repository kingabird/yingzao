import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import VideoProjectDialogs from "@/app/videos/video-project-dialogs";
import { useVideoProjectEditor } from "@/app/videos/use-video-project-editor";
import { POST } from "@/app/api/video-projects/[id]/shots/[shotId]/frames/route";
import { addVideoShot, createVideoProject, getVideoProjectById } from "./video-project-repository";
import { videoProjectFramePath } from "./video-project-media";
import type { VideoProject } from "./video-projects";

Object.defineProperty(globalThis, "requestAnimationFrame", { configurable: true, value: window.requestAnimationFrame.bind(window) });
const originalFetch = globalThis.fetch;
const originalStorage = process.env.YINGZAO_VIDEO_PROJECTS_PATH;
const originalMedia = process.env.YINGZAO_MEDIA_PATH;
let fixtureRoot: string | undefined;

afterEach(async () => {
  cleanup();
  globalThis.fetch = originalFetch;
  if (originalStorage === undefined) delete process.env.YINGZAO_VIDEO_PROJECTS_PATH;
  else process.env.YINGZAO_VIDEO_PROJECTS_PATH = originalStorage;
  if (originalMedia === undefined) delete process.env.YINGZAO_MEDIA_PATH;
  else process.env.YINGZAO_MEDIA_PATH = originalMedia;
  if (fixtureRoot) await rm(fixtureRoot, { recursive: true, force: true });
  fixtureRoot = undefined;
});

async function fixture() {
  fixtureRoot = await mkdtemp(join(tmpdir(), "yingzao-frame-upload-dom-"));
  process.env.YINGZAO_VIDEO_PROJECTS_PATH = join(fixtureRoot, "projects.json");
  process.env.YINGZAO_MEDIA_PATH = join(fixtureRoot, "media");
  const project = await createVideoProject({ title: "多图上传", brief: "测试镜头图片" });
  return (await addVideoShot(project.id, { id: "shot-1", title: "镜头一", durationSec: 15, purpose: "", actionEmotion: "", camera: "", sound: "", prompt: "画面", negativePrompt: "" }))!;
}

function Workspace({ initialProject }: { initialProject: VideoProject }) {
  const controller = useVideoProjectEditor({ initialProject, relatedPrompts: [], relatedAssets: [], promptOptions: [], assetOptions: [] });
  return <>
    <button type="button" onClick={(event) => controller.openFrameUploader("shot-1", event.currentTarget)}>添加镜头图片</button>
    <p>{controller.frameCount} 张已保存</p>
    <p>{controller.message}</p>
    <VideoProjectDialogs controller={controller} />
  </>;
}

function image(name: string) {
  return new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: "image/png" });
}

function select(files: File[]) {
  fireEvent.change(screen.getByLabelText("选择要上传的图片"), { target: { files } });
}

test("frame picker accepts multiple selections and drops, removes items, and rejects invalid files without losing valid choices", async () => {
  render(<Workspace initialProject={await fixture()} />);
  fireEvent.click(screen.getByRole("button", { name: "添加镜头图片" }));
  const picker = screen.getByLabelText("选择要上传的图片") as HTMLInputElement;
  assert.equal(picker.multiple, true);
  assert.equal((screen.getByRole("button", { name: "添加图片" }) as HTMLButtonElement).disabled, true);
  const first = image("first.png"), second = image("second.png"), third = image("third.png");
  select([first, second]);
  fireEvent.drop(screen.getByRole("button", { name: "图片上传区域" }), { dataTransfer: { files: [second, third] } });
  assert.equal(screen.getAllByRole("button", { name: /^移除 / }).length, 3);
  fireEvent.click(screen.getByRole("button", { name: "移除 second.png" }));
  const oversized = image("oversized.png");
  Object.defineProperty(oversized, "size", { value: 20 * 1024 * 1024 + 1 });
  select([new File(["text"], "bad.txt", { type: "text/plain" }), oversized]);
  assert.match(screen.getByRole("alert").textContent || "", /20 MB/);
  assert.ok(screen.getByText("first.png"));
  assert.ok(screen.getByText("third.png"));
  assert.ok(screen.getByRole("button", { name: "添加 2 张图片" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  assert.ok(screen.getByRole("dialog"));
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  assert.equal(screen.queryByRole("dialog"), null);
  fireEvent.click(screen.getByRole("button", { name: "添加镜头图片" }));
  assert.ok(screen.getByText("已选择 0 张图片。"));
});

test("batch upload saves every file in order to the selected shot and version and blocks duplicate submission", { timeout: 10_000 }, async () => {
  const project = await fixture();
  const files = [image("first.png"), image("second.png"), image("third.png")];
  const uploaded: string[] = [];
  let release: (() => void) | undefined;
  globalThis.fetch = async (url, init) => {
    const body = init!.body as FormData;
    uploaded.push((body.get("file") as File).name);
    assert.equal(body.get("versionId"), project.activeVersionId);
    if (uploaded.length === 1) await new Promise<void>((resolve) => { release = resolve; });
    return POST(new Request(`http://localhost${url}`, { ...init, headers: { origin: "http://localhost" } }), { params: Promise.resolve({ id: project.id, shotId: "shot-1" }) });
  };
  render(<Workspace initialProject={project} />);
  fireEvent.click(screen.getByRole("button", { name: "添加镜头图片" }));
  select(files);
  const form = screen.getByRole("dialog").querySelector("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => assert.equal(uploaded.length, 1));
  assert.equal((screen.getByLabelText("选择要上传的图片") as HTMLInputElement).disabled, true);
  assert.equal((screen.getByRole("button", { name: "取消" }) as HTMLButtonElement).disabled, true);
  assert.ok(screen.getByText("正在添加图片：0 / 3"));
  act(() => { release!(); });
  await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
  assert.deepEqual(uploaded, files.map((file) => file.name));
  assert.ok(screen.getByText("3 张已保存"));
  const saved = (await getVideoProjectById(project.id))!;
  assert.deepEqual(saved.shots[0].frames.map((frame) => frame.label), uploaded);
  for (let index = 0; index < files.length; index++) {
    const frame = saved.shots[0].frames[index];
    const bytes = await readFile(videoProjectFramePath(project.id, frame.file.fileName));
    assert.deepEqual(bytes, Buffer.from(await files[index].arrayBuffer()));
  }
});

test("partial upload failure keeps saved frames and retries only failed and remaining files", async () => {
  const project = await fixture();
  const uploaded: string[] = [];
  let fail = true;
  globalThis.fetch = async (url, init) => {
    const file = (init!.body as FormData).get("file") as File;
    uploaded.push(file.name);
    if (file.name === "second.png" && fail) return Response.json({ error: "保存失败" }, { status: 500 });
    return POST(new Request(`http://localhost${url}`, { ...init, headers: { origin: "http://localhost" } }), { params: Promise.resolve({ id: project.id, shotId: "shot-1" }) });
  };
  render(<Workspace initialProject={project} />);
  fireEvent.click(screen.getByRole("button", { name: "添加镜头图片" }));
  select([image("first.png"), image("second.png"), image("third.png")]);
  fireEvent.click(screen.getByRole("button", { name: "添加 3 张图片" }));
  await waitFor(() => assert.match(screen.getByRole("alert").textContent || "", /已添加 1 张，剩余 2 张/));
  assert.equal(screen.queryByRole("button", { name: "移除 first.png" }), null);
  assert.ok(screen.getByRole("button", { name: "移除 second.png" }));
  assert.ok(screen.getByRole("button", { name: "移除 third.png" }));
  assert.deepEqual(uploaded, ["first.png", "second.png"]);
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "添加 2 张图片" }));
  await waitFor(() => assert.ok(!screen.queryByRole("dialog")));
  assert.deepEqual(uploaded, ["first.png", "second.png", "second.png", "third.png"]);
  const saved = (await getVideoProjectById(project.id))!;
  assert.deepEqual(saved.shots[0].frames.map((frame) => frame.label), ["first.png", "second.png", "third.png"]);
});
