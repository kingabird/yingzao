import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rename, rm, symlink, realpath, access } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { applyNarrationVoice, deleteNarrationJob, getNarrationJob, narrationFile, normalizeNarrationInput, type NarrationProfile } from "./video-narration";
import { GET, POST } from "../app/api/tools/video-narration/route";
import { trustedJsonRequest } from "./test-request";
import { GET as getReferences, POST as uploadReference, PATCH as chooseReference } from "../app/api/tools/video-narration/reference/route";
import { DELETE } from "../app/api/tools/video-narration/[id]/route";

test("narration accepts plain text and validates scene structure without silently losing copy", () => {
  assert.equal(normalizeNarrationInput({ text: "你好", mode: "full_track", profile: "demo" }).script, "### 镜头 1\n你好\n");
  const input = { mode: "scenes", profile: "demo" };
  assert.equal(normalizeNarrationInput({ ...input, text: "### 镜头 1\n你好\n### 镜头 2｜画面\n再见" }).mode, "scenes");
  for (const text of ["没有标题", "遗漏的文字\n### 镜头 1\n正文", "### 镜头 1\n正文\n### 镜头 01\n重复", "### 镜头 1\n\n### 镜头 2\n正文", " ", "字".repeat(12001)]) {
    assert.throws(() => normalizeNarrationInput({ ...input, text }));
  }
  assert.throws(() => normalizeNarrationInput({ text: "### 镜头 1\n正文", mode: "full_track", profile: "demo" }));
});

test("the unconfigured public build reports disconnected and creates no narration job", { skip: existsSync(".private-build.json") }, async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "narration-disconnected-"));
  const previousRoot = process.env.YINGZAO_QWEN_ROOT;
  const previousStorage = process.env.YINGZAO_NARRATION_PATH;
  delete process.env.YINGZAO_QWEN_ROOT;
  process.env.YINGZAO_NARRATION_PATH = join(directory, "jobs");
  context.after(async () => {
    if (previousRoot === undefined) delete process.env.YINGZAO_QWEN_ROOT; else process.env.YINGZAO_QWEN_ROOT = previousRoot;
    if (previousStorage === undefined) delete process.env.YINGZAO_NARRATION_PATH; else process.env.YINGZAO_NARRATION_PATH = previousStorage;
    await rm(directory, { recursive: true, force: true });
  });

  const state = await GET();
  assert.deepEqual(await state.json(), { available: false, profiles: [], jobs: [], error: "Qwen 配音未连接" });
  const response = await POST(trustedJsonRequest("/api/tools/video-narration", "POST", { text: "你好", mode: "full_track", profile: "demo" }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "Qwen 配音未连接" });
  assert.equal(existsSync(join(directory, "jobs")), false);
});

test("generation rejects foreign origins before starting any process", async () => {
  const response = await POST(new Request("http://localhost:3000/api/tools/video-narration", { method: "POST", headers: { origin: "https://example.com", "content-type": "application/json" }, body: "{}" }));
  assert.equal(response.status, 403);
});

test("voice overrides preserve preset defaults, allow clearing tone, and reject unsupported input", () => {
  const profile: NarrationProfile = { name: "demo", model: "1.7b", speaker: "serena", instruction: "原始语气", speakers: ["serena", "vivian"], temperature: 0.9, top_k: 50, repetition_penalty: 1.08, pause_between_sentences_ms: 180 };
  const input = { text: "你好", mode: "full_track", profile: "demo" };
  assert.deepEqual(applyNarrationVoice(profile, normalizeNarrationInput(input)), profile);
  const changed = applyNarrationVoice(profile, normalizeNarrationInput({ ...input, speaker: " vivian ", instruction: " 温柔自然 " }));
  assert.equal(changed.speaker, "vivian");
  assert.equal(changed.instruction, "温柔自然");
  assert.equal(profile.speaker, "serena");
  assert.equal(profile.instruction, "原始语气");
  assert.equal(applyNarrationVoice(profile, { instruction: "" }).instruction, "");
  assert.throws(() => applyNarrationVoice(profile, { speaker: "unknown" }), /不支持这个音色/);
  assert.throws(() => applyNarrationVoice({ ...profile, model: "0.6b" }, { instruction: "开心" }), /不支持语气/);
  assert.equal(applyNarrationVoice({ ...profile, model: "0.6b" }, {}).instruction, "");
  for (const overrides of [{ speaker: " " }, { speaker: 4 }, { instruction: null }, { instruction: "字".repeat(1001) }]) {
    assert.throws(() => normalizeNarrationInput({ ...input, ...overrides }));
  }
});

test("preview jobs detect interrupted workers and constrain downloads to completed job outputs", async () => {
  const root = await mkdtemp(join(tmpdir(), "narration-test-"));
  const previous = process.env.YINGZAO_NARRATION_PATH;
  process.env.YINGZAO_NARRATION_PATH = root;
  try {
    const id = "11111111-1111-4111-8111-111111111111";
    const dir = join(root, id);
    await mkdir(join(dir, "output"), { recursive: true });
    const job = { id, status: "running", pid: 0, files: ["master.wav", "../secret", "timeline.json"] };
    await writeFile(join(dir, "job.json"), JSON.stringify(job));
    assert.equal((await getNarrationJob(id)).status, "failed");
    await assert.rejects(narrationFile(id, "master.wav"));
    await writeFile(join(dir, "job.json"), JSON.stringify({ ...job, status: "succeeded" }));
    await writeFile(join(dir, "output/master.wav"), "fixture");
    assert.equal(await narrationFile(id, "master.wav"), await realpath(join(dir, "output/master.wav")));
    await assert.rejects(narrationFile(id, "../secret"));
    await assert.rejects(getNarrationJob("../escape"));
    await writeFile(join(root, "secret.json"), "private");
    await symlink(join(root, "secret.json"), join(dir, "output/timeline.json"));
    await assert.rejects(narrationFile(id, "timeline.json"));
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_NARRATION_PATH; else process.env.YINGZAO_NARRATION_PATH = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test("deleting a terminal job removes only its files and refuses running jobs, foreign origins and symlink directories", async () => {
  const base = await mkdtemp(join(tmpdir(), "narration-delete-test-"));
  const root = join(base, "jobs");
  const previous = process.env.YINGZAO_NARRATION_PATH;
  process.env.YINGZAO_NARRATION_PATH = root;
  const id = "11111111-1111-4111-8111-111111111111";
  const sibling = "22222222-2222-4222-8222-222222222222";
  const linked = "33333333-3333-4333-8333-333333333333";
  try {
    for (const jobId of [id, sibling]) {
      await mkdir(join(root, jobId, "output"), { recursive: true });
      await writeFile(join(root, jobId, "job.json"), JSON.stringify({ id: jobId, status: "running", pid: process.pid, createdAt: new Date().toISOString(), files: ["master.wav"] }));
      await writeFile(join(root, jobId, "output/master.wav"), "audio fixture");
    }
    await writeFile(join(base, "original.txt"), "preserve source");
    await symlink(join(base, "original.txt"), join(root, id, "external-link.txt"));
    const context = { params: Promise.resolve({ id }) };
    assert.equal((await DELETE(new Request(`http://localhost:3000/api/tools/video-narration/${id}`, { method: "DELETE", headers: { origin: "https://other.example" } }), context)).status, 403);
    await assert.rejects(deleteNarrationJob(id), /正在生成/);
    await access(join(root, id, "output/master.wav"));
    await writeFile(join(root, id, "job.json"), JSON.stringify({ id, status: "succeeded", files: ["master.wav"] }));
    const response = await DELETE(new Request(`http://localhost:3000/api/tools/video-narration/${id}`, { method: "DELETE", headers: { origin: "http://localhost:3000" } }), context);
    assert.equal(response.status, 200);
    await assert.rejects(access(join(root, id)));
    await assert.rejects(getNarrationJob(id));
    await assert.rejects(narrationFile(id, "master.wav"));
    assert.equal(await readFile(join(base, "original.txt"), "utf8"), "preserve source");
    await access(join(root, sibling, "output/master.wav"));
    await symlink(join(root, sibling), join(root, linked));
    await assert.rejects(deleteNarrationJob(linked), /无效/);
    await assert.rejects(deleteNarrationJob("../escape"));
    await writeFile(join(root, sibling, "job.json"), JSON.stringify({ id: sibling, status: "failed", files: [] }));
    await deleteNarrationJob(sibling);
    await assert.rejects(access(join(root, sibling)));
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_NARRATION_PATH; else process.env.YINGZAO_NARRATION_PATH = previous;
    await rm(base, { recursive: true, force: true });
  }
});



test("clone WAV validation rejects disguised, malformed and overlong audio", async () => {
  const { validateCloneWav } = await import("./video-narration");
  const wav = Buffer.alloc(44 + 24000 * 2 * 4);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  assert.equal(validateCloneWav(wav), 4);
  assert.throws(() => validateCloneWav(Buffer.from("fake.wav")));
  const broken = Buffer.from(wav); broken.writeUInt32LE(9999999, 40);
  assert.throws(() => validateCloneWav(broken));
  const compressed = Buffer.from(wav); compressed.writeUInt16LE(3, 20);
  assert.throws(() => validateCloneWav(compressed));
  const profile: NarrationProfile = { name: "voice-clone", model: "base", speaker: "", instruction: "", temperature: 0.9, top_k: 50, repetition_penalty: 1.05, pause_between_sentences_ms: 180 };
  assert.equal(applyNarrationVoice(profile, {}).model, "base");
  assert.throws(() => applyNarrationVoice(profile, { instruction: "开心" }));
  const form = new FormData(); form.set("reference", new Blob([wav]), "ref.wav");
  form.set("referenceText", "参考原文");
  const denied = await POST(new Request("http://localhost:3000/api/tools/video-narration", { method: "POST", headers: { origin: "https://evil.example" }, body: form }));
  assert.equal(denied.status, 403);
  const missing = await POST(new Request("http://localhost:3000/api/tools/video-narration", { method: "POST", headers: { origin: "http://localhost:3000" }, body: new FormData() }));
  assert.equal(missing.status, 400);
});

test("default clone reference survives reload and invalid replacement without changing job references", async () => {
  const { saveCloneReference, loadCloneReference, listCloneReferences, selectCloneReference } = await import("./video-narration");
  const root = await mkdtemp(join(tmpdir(), "default-clone-test-"));
  const previous = process.env.YINGZAO_NARRATION_PATH;
  process.env.YINGZAO_NARRATION_PATH = root;
  try {
    assert.equal(await loadCloneReference(), null);
    const wav = Buffer.alloc(44 + 24000 * 2 * 4);
    wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
    await saveCloneReference(new File([wav], "my-voice.wav"), "  参考原文  ");
    const saved = await loadCloneReference();
    assert.equal(saved?.name, "my-voice.wav"); assert.equal(saved?.text, "参考原文");
    assert.deepEqual(Buffer.from(saved!.audio, "base64"), wav);
    await assert.rejects(saveCloneReference(new File(["not wav"], "broken.wav"), "新原文"));
    assert.deepEqual(await loadCloneReference(), saved);
    await saveCloneReference(new File([wav], "new.wav"), "更新的原文");
    assert.equal((await loadCloneReference())?.text, "更新的原文");
    assert.equal((await listCloneReferences()).references.length, 2);
    assert.deepEqual(await selectCloneReference(saved!.id), saved);
    assert.deepEqual(await loadCloneReference(), saved);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_NARRATION_PATH; else process.env.YINGZAO_NARRATION_PATH = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test("clone reference API retains legacy and same-name uploads, persists selection and protects failed writes", async () => {
  const { listCloneReferences, loadCloneReference, saveCloneReference } = await import("./video-narration");
  const root = await mkdtemp(join(tmpdir(), "clone-library-test-"));
  const previous = process.env.YINGZAO_NARRATION_PATH;
  process.env.YINGZAO_NARRATION_PATH = root;
  const wav = Buffer.alloc(44 + 24000 * 2 * 4);
  wav.write("RIFF"); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
  const legacy = JSON.stringify({ name: "same.wav", text: "原有音色", duration: 4, audio: wav.toString("base64") });
  const url = "http://localhost:3000/api/tools/video-narration/reference";
  const patch = (body: string, origin = "http://localhost:3000") => chooseReference(new Request(url, { method: "PATCH", headers: { origin, "content-type": "application/json" }, body }));
  try {
    await writeFile(join(root, "default-reference.json"), legacy);
    const initial = await (await getReferences()).json();
    assert.equal(initial.references.length, 1);
    assert.equal(initial.reference.id, "legacy-default");
    const oldBytes = Buffer.from(initial.reference.audio, "base64");
    assert.deepEqual(oldBytes, wav);
    const form = new FormData(); form.set("reference", new File([wav], "same.wav")); form.set("referenceText", "新上传的原文");
    assert.equal((await uploadReference(new Request(url, { method: "POST", headers: { origin: "https://other.example" }, body: form }))).status, 403);
    const uploaded = await uploadReference(new Request(url, { method: "POST", headers: { origin: "http://localhost:3000" }, body: form }));
    assert.equal(uploaded.status, 200);
    const added = await uploaded.json();
    const afterUpload = await (await getReferences()).json();
    assert.equal(afterUpload.references.length, 2);
    assert.equal(afterUpload.reference.id, added.id);
    assert.equal(afterUpload.reference.text, "新上传的原文");
    assert.ok(afterUpload.references.every((item: Record<string, unknown>) => !("audio" in item) && !("text" in item)));
    assert.equal((await patch(JSON.stringify({ id: "legacy-default" }), "https://other.example")).status, 403);
    for (const body of ["null", "{}", "{", JSON.stringify({ id: 2 })]) assert.equal((await patch(body)).status, 400);
    assert.equal((await patch(JSON.stringify({ id: "../default-reference" }))).status, 404);
    assert.equal((await patch(" ".repeat(1025))).status, 413);
    assert.equal((await loadCloneReference())?.id, added.id);
    const selected = await patch(JSON.stringify({ id: "legacy-default" }));
    assert.equal(selected.status, 200);
    assert.equal((await selected.json()).reference.text, "原有音色");
    assert.equal((await loadCloneReference())?.id, "legacy-default");
    await assert.rejects(saveCloneReference(new File(["bad wav"], "broken.wav"), "错误音频"));
    assert.equal((await listCloneReferences()).references.length, 2);
    assert.equal((await loadCloneReference())?.id, "legacy-default");
    const parallel = await Promise.all([saveCloneReference(new File([wav], "same.wav"), "音色三"), saveCloneReference(new File([wav], "same.wav"), "音色四")]);
    assert.equal((await listCloneReferences()).references.length, 4);
    for (const saved of parallel) {
      const response = await patch(JSON.stringify({ id: saved.id }));
      assert.equal((await response.json()).reference.text, saved.text);
    }
    assert.equal(await readFile(join(root, "default-reference.json"), "utf8"), legacy);
    const current = await loadCloneReference();
    // Force a real filesystem write failure before any index commit.
    await rename(join(root, "clone-references"), join(root, "saved-references"));
    await writeFile(join(root, "clone-references"), "blocked directory");
    await assert.rejects(saveCloneReference(new File([wav], "failed.wav"), "保存失败"));
    await rm(join(root, "clone-references"));
    await rename(join(root, "saved-references"), join(root, "clone-references"));
    assert.deepEqual(await loadCloneReference(), current);
    assert.equal((await listCloneReferences()).references.length, 4);
  } finally {
    if (previous === undefined) delete process.env.YINGZAO_NARRATION_PATH; else process.env.YINGZAO_NARRATION_PATH = previous;
    await rm(root, { recursive: true, force: true });
  }
});
