import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { validateMediaDescriptor, type MediaDescriptor } from "./assets";
import { downloadMediaDescriptor } from "./media-downloader";
import { assertPublicMediaUrl } from "./media-url-policy";

export type BrowserDownloadJob = {
  id: string;
  status: "queued" | "downloading" | "ready" | "failed";
  fileName: string;
  mimeType: string;
  byteSize: number;
  error: string;
  createdAt: string;
  updatedAt: string;
};

type Processor = typeof downloadMediaDescriptor;

function defaultRoot() {
  return process.env.YINGZAO_BROWSER_DOWNLOADS_PATH || join(process.cwd(), ".runtime", "browser-downloads");
}

function jobDirectory(id: string, root: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("下载任务编号无效");
  return join(root, id);
}

async function writeJob(job: BrowserDownloadJob, root: string) {
  const directory = jobDirectory(job.id, root);
  await mkdir(directory, { recursive: true });
  const pending = join(directory, "job.json.pending");
  await writeFile(pending, `${JSON.stringify(job, null, 2)}\n`, "utf8");
  await rename(pending, join(directory, "job.json"));
}

export async function getBrowserDownloadJob(id: string, root = defaultRoot()) {
  try {
    return JSON.parse(await readFile(join(jobDirectory(id, root), "job.json"), "utf8")) as BrowserDownloadJob;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

export function browserDownloadFilePath(job: BrowserDownloadJob, root = defaultRoot()) {
  if (basename(job.fileName) !== job.fileName) throw new Error("下载文件名无效");
  return join(jobDirectory(job.id, root), job.fileName);
}

export async function cleanupExpiredBrowserDownloads(root = defaultRoot(), maxAgeMs = 24 * 60 * 60 * 1000) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  const cutoff = Date.now() - maxAgeMs;
  await Promise.all(entries.filter((entry) => entry.isDirectory()).map(async (entry) => {
    const directory = join(root, entry.name);
    const info = await stat(directory).catch(() => undefined);
    if (info && info.mtimeMs < cutoff) await rm(directory, { recursive: true, force: true });
  }));
}

export function scheduleBrowserDownloadCleanup(id: string, delayMs = 6 * 60 * 60 * 1000, root = defaultRoot()) {
  const timer = setTimeout(() => { void rm(jobDirectory(id, root), { recursive: true, force: true }); }, delayMs);
  timer.unref();
}

export async function createBrowserDownloadJob(value: unknown, root = defaultRoot(), processor: Processor = downloadMediaDescriptor) {
  await cleanupExpiredBrowserDownloads(root);
  const descriptor = validateMediaDescriptor(value);
  if (descriptor.kind !== "video") throw new Error("这里只能下载视频");
  await assertPublicMediaUrl(descriptor.sourceUrl);
  if (descriptor.audioSourceUrl) await assertPublicMediaUrl(descriptor.audioSourceUrl);

  const id = randomUUID();
  const extension = descriptor.transport === "direct" && new URL(descriptor.sourceUrl).pathname.toLowerCase().endsWith(".webm") ? "webm" : "mp4";
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
  const now = new Date().toISOString();
  const job: BrowserDownloadJob = { id, status: "queued", fileName: `映造视频-${stamp}.${extension}`, mimeType: "", byteSize: 0, error: "", createdAt: now, updatedAt: now };
  await writeJob(job, root);

  const task = (async () => {
    const directory = jobDirectory(id, root);
    const destination = browserDownloadFilePath(job, root);
    const update = async (changes: Partial<BrowserDownloadJob>) => {
      Object.assign(job, changes, { updatedAt: new Date().toISOString() });
      await writeJob(job, root);
    };
    await update({ status: "downloading", error: "" });
    try {
      const result = await processor({ descriptor: descriptor as MediaDescriptor, destination, taskDirectory: join(directory, "tasks") });
      await update({ status: "ready", mimeType: result.mimeType, byteSize: result.byteSize });
    } catch (error) {
      await rm(destination, { force: true });
      await rm(`${destination}.pending`, { force: true });
      await update({ status: "failed", error: error instanceof Error ? error.message : "视频下载失败" });
    } finally {
      await rm(join(directory, "tasks"), { recursive: true, force: true });
    }
  })();

  return { job, task };
}
