import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { constants, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { createJsonRepository } from "./json-repository";

const exec = promisify(execFile);
const worker = join(process.cwd(), "scripts/video-narration-worker.py");
const root = () => process.env.YINGZAO_NARRATION_PATH ? resolve(/* turbopackIgnore: true */ process.env.YINGZAO_NARRATION_PATH) : join(process.cwd(), ".runtime/video-narration");
export function configuredQwenRoot() {
  const configured = process.env.YINGZAO_QWEN_ROOT?.trim();
  if (configured) return resolve(/* turbopackIgnore: true */ configured);

  // Existing private installations relied on this default before the public release.
  if (existsSync(join(process.cwd(), ".private-build.json"))) {
    return join(homedir(), "Documents/AI/qwen3");
  }
}

function requireQwenRoot() {
  const directory = configuredQwenRoot();
  if (!directory) throw new NarrationError("Qwen 配音未连接", 503);
  return directory;
}

const python = (directory: string) => join(directory, ".venv-service/bin/python");
export type NarrationProfile = { name: string; label?: string; available?: boolean; error?: string; model: string; speaker: string; instruction: string; speakers?: string[]; temperature: number; top_k: number; repetition_penalty: number; pause_between_sentences_ms: number };
export type NarrationJob = { id: string; mode: "full_track" | "scenes"; model?: string; profile: string; referenceName?: string; referenceDuration?: number; speaker?: string; instruction?: string; status: "queued" | "running" | "succeeded" | "failed"; createdAt: string; finishedAt?: string; pid: number; error?: string; files: string[]; duration?: number };
type NarrationVoiceOverrides = { speaker?: string; instruction?: string };
export class NarrationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function normalizeNarrationInput(value: unknown): { text: string; script: string; profile: string; mode: "scenes" | "full_track" } & NarrationVoiceOverrides {
  if (!value || typeof value !== "object") throw new NarrationError("请填写配音文稿");
  const input = value as Record<string, unknown>;
  if (typeof input.text !== "string" || !input.text.trim() || input.text.length > 12000) throw new NarrationError("文稿需要为 1–12000 字");
  if (input.mode !== "scenes" && input.mode !== "full_track") throw new NarrationError("请选择配音模式");
  if (typeof input.profile !== "string" || !input.profile.trim()) throw new NarrationError("请选择配音预设");
  if (input.speaker !== undefined && (typeof input.speaker !== "string" || !input.speaker.trim() || input.speaker.length > 80)) throw new NarrationError("请选择有效音色");
  if (input.instruction !== undefined && (typeof input.instruction !== "string" || input.instruction.length > 1000)) throw new NarrationError("语气说明不能超过 1000 字");
  const text = input.text.trim();
  let script = `### 镜头 1\n${text}\n`;
  if (input.mode === "scenes") {
    const headings = [...text.matchAll(/^#{2,}\s*镜头\s*(\d+)(?:\s*[｜|].*)?$/gm)];
    if (!headings.length || text.slice(0, headings[0].index).trim()) throw new NarrationError("分镜文稿请从「### 镜头 1」开始，每个镜头下填写口播文字");
    const ids = headings.map((heading) => Number(heading[1]));
    if (ids.some((id) => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length) throw new NarrationError("镜头编号必须为不重复的正整数");
    if (headings.some((heading, index) => !text.slice(heading.index! + heading[0].length, headings[index + 1]?.index).trim())) throw new NarrationError("每个镜头都需要口播文字");
    script = `${text}\n`;
  } else if (/^#{2,}\s*镜头\s*\d+/m.test(text)) {
    throw new NarrationError("全文配音请只填写口播正文；带镜头标题的文稿请选择分镜配音");
  }
  return { text, script, profile: input.profile, mode: input.mode, speaker: (input.speaker as string | undefined)?.trim(), instruction: (input.instruction as string | undefined)?.trim() };
}

export function applyNarrationVoice(profile: NarrationProfile, overrides: NarrationVoiceOverrides): NarrationProfile {
  if (profile.available === false) throw new NarrationError(profile.error || "配音模型未就绪", 503);
  if (profile.model === "base") {
    if (overrides.speaker || overrides.instruction) throw new NarrationError("音色克隆使用参考音频，不接受固定音色或语气指令");
    return { ...profile, speaker: "", instruction: "" };
  }
  if (!["1.7b", "0.6b"].includes(profile.model)) throw new NarrationError("此配音模型已不支持，请重新选择预设");
  const speaker = overrides.speaker ?? profile.speaker;
  const supported = profile.speakers ?? [profile.speaker];
  if (!supported.some((item) => item.toLowerCase() === speaker.toLowerCase())) throw new NarrationError("当前模型不支持这个音色，请重新选择");
  if (profile.model !== "1.7b" && overrides.instruction) throw new NarrationError("当前模型不支持语气指令，请选择 1.7B 配音预设");
  return { ...profile, speaker, instruction: profile.model === "1.7b" ? overrides.instruction ?? profile.instruction : "" };
}

export async function narrationProfiles(directory = requireQwenRoot()): Promise<NarrationProfile[]> {
  try {
    await Promise.all([access(python(directory), constants.X_OK), access(join(directory, ".venv-mlx/bin/python"), constants.X_OK)]);
    const { stdout } = await exec(python(directory), [worker, "--qwen-root", directory], { cwd: directory, timeout: 15000, maxBuffer: 1024 * 1024 });
    const profiles = JSON.parse(stdout) as NarrationProfile[];
    if (!Array.isArray(profiles) || !profiles.length) throw new Error("没有配音预设");
    return profiles;
  } catch { throw new NarrationError("Qwen 配音工具未就绪，请检查本机 Qwen3 环境、MLX 解释器与配音预设", 503); }
}

function jobDir(id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new NarrationError("没有找到配音任务", 404);
  return join(root(), id);
}

export async function getNarrationJob(id: string): Promise<NarrationJob> {
  let job: NarrationJob;
  try { job = JSON.parse(await readFile(join(jobDir(id), "job.json"), "utf8")); }
  catch { throw new NarrationError("没有找到配音任务", 404); }
  if (job.status === "queued" || job.status === "running") {
    try { if (!job.pid || (job.status === "queued" && Date.now() - Date.parse(job.createdAt) > 30000)) throw new Error(); process.kill(job.pid, 0); }
    catch { return { ...job, status: "failed", error: "配音进程已中断，请重新生成" }; }
  }
  return job;
}

export async function listNarrationJobs() {
  const names = await readdir(root()).catch(() => [] as string[]);
  const jobs = await Promise.all(names.filter((name) => /^[a-f0-9-]{36}$/.test(name)).map((id) => getNarrationJob(id).catch(() => null)));
  return jobs.filter((job): job is NarrationJob => job !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteNarrationJob(id: string) {
  const dir = jobDir(id);
  const [base, info] = await Promise.all([realpath(root()), lstat(dir).catch(() => null)]);
  if (!info) throw new NarrationError("没有找到配音任务", 404);
  if (info.isSymbolicLink() || !info.isDirectory() || await realpath(dir) !== join(base, id)) throw new NarrationError("无效的配音任务目录", 400);
  const job = await getNarrationJob(id);
  if (job.status === "queued" || job.status === "running") throw new NarrationError("配音正在生成，请完成后再删除", 409);
  // Keep the record until its outputs have been removed, so cleanup failures remain visible.
  const files = await readdir(dir);
  for (const file of files.filter((name) => name !== "job.json")) await rm(join(dir, file), { recursive: true, force: true });
  await rm(dir, { recursive: true });
}

let creating = false;
export async function createNarrationJob(value: unknown, reference?: { file: File; text: string }) {
  const input = normalizeNarrationInput(value);
  if (creating) throw new NarrationError("正在提交配音任务，请稍候", 409);
  creating = true;
  try {
    const directory = requireQwenRoot();
    const [profiles, jobs] = await Promise.all([narrationProfiles(directory), listNarrationJobs()]);
    if (jobs.some((job) => job.status === "running" || job.status === "queued")) throw new NarrationError("已有配音任务正在运行，请完成后再生成", 409);
    const selectedProfile = profiles.find((item) => item.name === input.profile);
    if (!selectedProfile) throw new NarrationError("配音预设不存在，请刷新页面");
    const profile = applyNarrationVoice(selectedProfile, input);
    let referenceBytes: Buffer | undefined;
    let referenceDuration: number | undefined;
    if (profile.model === "base") {
      if (!reference || !reference.text.trim() || reference.text.length > 3000) throw new NarrationError("请上传参考音频并填写对应原文（最多 3000 字）");
      if (reference.file.size > 12 * 1024 * 1024) throw new NarrationError("参考音频不能超过 12 MB", 413);
      referenceBytes = Buffer.from(await reference.file.arrayBuffer());
      referenceDuration = validateCloneWav(referenceBytes);
    } else if (reference) throw new NarrationError("只有 Base 音色克隆接受参考音频");
    const id = randomUUID();
    const dir = jobDir(id);
    await mkdir(dir, { recursive: true });
    const job: NarrationJob = { id, mode: input.mode, model: profile.model, profile: profile.name, referenceName: reference?.file.name.slice(0, 200), referenceDuration, speaker: profile.speaker, instruction: profile.instruction, status: "queued", createdAt: new Date().toISOString(), pid: process.pid, files: [] };
    await Promise.all([
      writeFile(join(dir, "script.md"), input.script),
      writeFile(join(dir, "profiles.json"), JSON.stringify({ profiles: { [profile.name]: profile } })),
      writeFile(join(dir, "narration.yaml"), JSON.stringify({ profile: profile.name, script: "script.md", output: "output", generation_mode: input.mode })),
      writeFile(join(dir, "job.json"), JSON.stringify(job)),
    ]);
    if (referenceBytes && reference) {
      await writeFile(join(dir, "reference.wav"), referenceBytes);
      await writeFile(join(dir, "reference.txt"), reference.text.trim());
    }
    const child = spawn(python(directory), [worker, "--qwen-root", directory, "--job-dir", dir], { cwd: directory, detached: true, stdio: "ignore" });
    try { await new Promise<void>((resolveSpawn, reject) => { child.once("spawn", resolveSpawn); child.once("error", reject); }); }
    catch {
      await writeFile(join(dir, "job.json"), JSON.stringify({ ...job, status: "failed", error: "无法启动 Qwen 配音进程" }));
      throw new NarrationError("无法启动 Qwen 配音进程", 503);
    }
    child.unref();
    // The worker owns job.json after spawn; do not overwrite its terminal result.
    return { ...job, pid: child.pid! };
  } finally { creating = false; }
}

export async function narrationFile(id: string, file: string) {
  const job = await getNarrationJob(id);
  if (job.status !== "succeeded" || !job.files.includes(file) || !/^(?:scenes\/scene-\d+\.wav|master\.wav|full-track\.wav|timeline\.json|manifest\.json|full-track-manifest\.json)$/.test(file)) throw new NarrationError("音频文件未就绪或不存在", 404);
  const dir = await realpath(join(jobDir(id), "output"));
  const path = await realpath(join(dir, file));
  if (!path.startsWith(dir + sep)) throw new NarrationError("无效文件路径", 404);
  return path;
}

export function validateCloneWav(bytes: Buffer): number {
  const invalid = () => new NarrationError("参考音频须为 3–30 秒的 PCM WAV，单声道或双声道，16/24/32 位，采样率 16–96 kHz");
  if (bytes.length > 12 * 1024 * 1024) throw new NarrationError("参考音频不能超过 12 MB", 413);
  if (bytes.length < 44 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WAVE" || bytes.readUInt32LE(4) + 8 !== bytes.length) throw invalid();
  let rate = 0, block = 0, dataLength = 0;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const name = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (start + size > bytes.length) throw invalid();
    if (name === "fmt ") {
      if (size < 16 || rate) throw invalid();
      const format = bytes.readUInt16LE(start), channels = bytes.readUInt16LE(start + 2), bits = bytes.readUInt16LE(start + 14);
      rate = bytes.readUInt32LE(start + 4); block = bytes.readUInt16LE(start + 12);
      if (format !== 1 || ![1, 2].includes(channels) || ![16, 24, 32].includes(bits) || rate < 16000 || rate > 96000 || block !== channels * bits / 8 || bytes.readUInt32LE(start + 8) !== rate * block) throw invalid();
    }
    if (name === "data") { if (dataLength) throw invalid(); dataLength = size; }
    offset = start + size + (size % 2);
  }
  const duration = dataLength / (rate * block);
  if (!Number.isFinite(duration) || duration < 3 || duration > 30 || dataLength % block) throw invalid();
  return duration;
}

export type CloneReferenceSummary = { id: string; name: string; duration: number };
export type SavedCloneReference = CloneReferenceSummary & { text: string; audio: string };
type CloneReferenceStore = { selectedId: string | null; references: CloneReferenceSummary[] };
const legacyReferenceId = "legacy-default";
const validReferenceId = (id: string) => id === legacyReferenceId || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const referenceSummary = ({ id, name, duration }: SavedCloneReference): CloneReferenceSummary => ({ id, name, duration });

function cloneReferenceRepository() {
  return createJsonRepository<CloneReferenceStore>({
    storagePath: join(root(), "clone-references.json"),
    schemaVersion: 1,
    defaultValue: () => ({ selectedId: null, references: [] }),
    validate(value) {
      const store = value as CloneReferenceStore;
      if (!store || !Array.isArray(store.references)
        || store.references.some((item) => !item || typeof item.id !== "string" || !validReferenceId(item.id) || typeof item.name !== "string" || !item.name || !Number.isFinite(item.duration) || item.duration < 3 || item.duration > 30)
        || new Set(store.references.map((item) => item.id)).size !== store.references.length
        || (store.references.length ? !store.references.some((item) => item.id === store.selectedId) : store.selectedId !== null)) throw new Error("已保存音色列表无效");
      return store;
    },
  });
}

async function readLegacyCloneReference(): Promise<SavedCloneReference | null> {
  try { return { ...JSON.parse(await readFile(join(root(), "default-reference.json"), "utf8")), id: legacyReferenceId }; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}

async function withLegacyCloneReference(store: CloneReferenceStore): Promise<CloneReferenceStore> {
  if (store.references.length) return store;
  const legacy = await readLegacyCloneReference();
  return legacy ? { selectedId: legacy.id, references: [referenceSummary(legacy)] } : store;
}

async function readStoredCloneReference(store: CloneReferenceStore, id: string): Promise<SavedCloneReference> {
  if (!store.references.some((item) => item.id === id)) throw new NarrationError("没有找到已保存的音色，请刷新页面", 404);
  const saved = id === legacyReferenceId ? await readLegacyCloneReference() : JSON.parse(await readFile(join(root(), "clone-references", `${id}.json`), "utf8")) as SavedCloneReference;
  if (!saved || saved.id !== id || typeof saved.text !== "string" || !saved.text.trim() || saved.text.length > 3000 || typeof saved.audio !== "string") throw new Error("已保存音色内容无效");
  validateCloneWav(Buffer.from(saved.audio, "base64"));
  return saved;
}

export async function listCloneReferences() {
  const store = await withLegacyCloneReference(await cloneReferenceRepository().read());
  return { references: store.references, reference: store.selectedId ? await readStoredCloneReference(store, store.selectedId) : null };
}

export async function loadCloneReference(): Promise<SavedCloneReference | null> {
  return (await listCloneReferences()).reference;
}

export async function selectCloneReference(id: string): Promise<SavedCloneReference> {
  return cloneReferenceRepository().transaction(async (current, commit) => {
    const store = await withLegacyCloneReference(current);
    const saved = await readStoredCloneReference(store, id);
    await commit({ ...store, selectedId: saved.id });
    return saved;
  });
}

export async function saveCloneReference(file: File, text: string): Promise<SavedCloneReference> {
  if (!text.trim() || text.length > 3000) throw new NarrationError("请填写参考音频原文（最多 3000 字）");
  if (file.size > 12 * 1024 * 1024) throw new NarrationError("参考音频不能超过 12 MB", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const duration = validateCloneWav(bytes);
  const saved: SavedCloneReference = { id: randomUUID(), name: file.name.slice(0, 200) || "参考音频.wav", text: text.trim(), audio: bytes.toString("base64"), duration };
  return cloneReferenceRepository().transaction(async (current, commit) => {
    const store = await withLegacyCloneReference(current);
    const directory = join(root(), "clone-references");
    await mkdir(directory, { recursive: true });
    const path = join(directory, `${saved.id}.json`);
    try {
      await writeFile(path, JSON.stringify(saved), { mode: 0o600, flag: "wx" });
      await commit({ selectedId: saved.id, references: [referenceSummary(saved), ...store.references] });
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
    return saved;
  });
}

export async function readNarrationRequest(request: Request, limit: number) {
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) while (true) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.byteLength;
    if (size > limit) { await reader.cancel(); throw new NarrationError("请求过大", 413); }
    chunks.push(next.value);
  }
  return Buffer.concat(chunks);
}
