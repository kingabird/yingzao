import { setDefaultResultOrder } from "node:dns";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assetStoragePaths, getAsset, publishAssetDownload, updateAsset, type AssetKind, type AssetStorageInput, type MediaDescriptor } from "./assets";
import { muxDirectMedia, remuxHls, stageHlsMedia } from "./ffmpeg-media";
import { assertPublicMediaUrl } from "./media-url-policy";

export class MediaDownloadError extends Error {}

// Some media CDNs advertise IPv6 even when the local route resets TLS connections.
// Prefer IPv4 while retaining IPv6 as a fallback for hosts that only publish AAAA records.
setDefaultResultOrder("ipv4first");

type DirectDownloadOptions = {
  sourceUrl: string;
  destination: string;
  kind: AssetKind;
  maxBytes: number;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
  validateUrl?: typeof assertPublicMediaUrl;
};

function detectedMime(bytes: Uint8Array, kind: AssetKind) {
  if (kind === "image") {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (bytes.slice(0, 8).every((value, index) => value === [137, 80, 78, 71, 13, 10, 26, 10][index])) return "image/png";
    if (String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
    if (String.fromCharCode(...bytes.slice(0, 6)).startsWith("GIF8")) return "image/gif";
    throw new MediaDownloadError("下载内容不是支持的图片");
  }
  if (String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") return "video/mp4";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "video/webm";
  throw new MediaDownloadError("下载内容不是支持的视频");
}

async function downloadDirectMediaOnce({ sourceUrl, destination, kind, maxBytes, timeoutMs = 120000, fetchImpl = fetch, validateUrl = assertPublicMediaUrl }: DirectDownloadOptions) {
  let current = sourceUrl;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  timeout.unref();
  const temporary = `${destination}.pending`;
  try {
    let response: Response | undefined;
    for (let redirects = 0; redirects <= 5; redirects += 1) {
      await validateUrl(current);
      response = await fetchImpl(current, { redirect: "manual", signal: controller.signal });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || redirects === 5) throw new MediaDownloadError("媒体重定向过多或无效");
        current = new URL(location, current).toString();
        continue;
      }
      break;
    }
    if (!response?.ok || !response.body) throw new MediaDownloadError(`媒体下载失败（${response?.status ?? "无响应"}）`);
    await mkdir(dirname(destination), { recursive: true });
    const handle = await open(temporary, "w");
    const reader = response.body.getReader();
    let byteSize = 0;
    let first = new Uint8Array();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        byteSize += value.byteLength;
        if (byteSize > maxBytes) throw new MediaDownloadError("媒体超过大小限制");
        if (first.byteLength < 16) first = new Uint8Array([...first, ...value.slice(0, 16 - first.byteLength)]);
        await handle.write(value);
      }
    } finally {
      await handle.close();
    }
    const mimeType = detectedMime(first, kind);
    await rename(temporary, destination);
    return { mimeType, byteSize, finalUrl: current };
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function networkErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return "媒体网络请求失败";
  const cause = "cause" in error && error.cause && typeof error.cause === "object" ? error.cause as { code?: unknown; message?: unknown } : undefined;
  const detail = typeof cause?.code === "string" ? cause.code : typeof cause?.message === "string" ? cause.message : "";
  return detail ? `媒体网络请求失败（${detail}）` : `媒体网络请求失败（${error.message}）`;
}

export async function downloadDirectMedia(options: DirectDownloadOptions) {
  const retryDelayMs = options.retryDelayMs ?? 250;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await downloadDirectMediaOnce(options);
    } catch (error) {
      if (error instanceof MediaDownloadError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw new MediaDownloadError("媒体下载超时");
      lastError = error;
      if (attempt < 2 && retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }
  throw new MediaDownloadError(networkErrorMessage(lastError));
}

const activeJobs = new Map<string, Promise<void>>();
let hlsTail: Promise<void> = Promise.resolve();

export async function downloadMediaDescriptor({ descriptor, destination, taskDirectory, directDownloader = downloadDirectMedia, directMuxer = muxDirectMedia }: {
  descriptor: MediaDescriptor;
  destination: string;
  taskDirectory: string;
  directDownloader?: typeof downloadDirectMedia;
  directMuxer?: typeof muxDirectMedia;
}) {
  if (descriptor.transport === "hls") {
    const run = async () => {
      const { localPlaylist } = await stageHlsMedia({ sourceUrl: descriptor.sourceUrl, taskDirectory: join(taskDirectory, "video") });
      const audioPlaylist = descriptor.audioSourceUrl
        ? (await stageHlsMedia({ sourceUrl: descriptor.audioSourceUrl, taskDirectory: join(taskDirectory, "audio") })).localPlaylist
        : undefined;
      await mkdir(dirname(destination), { recursive: true });
      const temporary = `${destination}.pending`;
      try {
        await remuxHls({ localPlaylist, audioPlaylist, destination: temporary });
        await rename(temporary, destination);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    };
    const queued = hlsTail.then(run, run);
    hlsTail = queued.then(() => undefined, () => undefined);
    await queued;
    const info = await stat(destination);
    return { mimeType: "video/mp4", byteSize: info.size };
  }

  if (descriptor.kind === "video" && descriptor.audioSourceUrl) {
    const videoPath = join(taskDirectory, "video", "source.bin");
    const audioPath = join(taskDirectory, "audio", "source.bin");
    await directDownloader({ sourceUrl: descriptor.sourceUrl, destination: videoPath, kind: "video", maxBytes: 2 * 1024 * 1024 * 1024 });
    await directDownloader({ sourceUrl: descriptor.audioSourceUrl, destination: audioPath, kind: "video", maxBytes: 512 * 1024 * 1024 });
    await mkdir(dirname(destination), { recursive: true });
    const temporary = `${destination}.pending`;
    try {
      await directMuxer({ videoPath, audioPath, destination: temporary });
      await rename(temporary, destination);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    const info = await stat(destination);
    return { mimeType: "video/mp4", byteSize: info.size };
  }

  return directDownloader({
    sourceUrl: descriptor.sourceUrl,
    destination,
    kind: descriptor.kind,
    maxBytes: descriptor.kind === "image" ? 50 * 1024 * 1024 : 2 * 1024 * 1024 * 1024,
  });
}

export function enqueueAssetDownload(assetId: string, options: AssetStorageInput = {}) {
  const existing = activeJobs.get(assetId);
  if (existing) return existing;
  const task = (async () => {
    const asset = await getAsset(assetId, options);
    if (!asset || asset.status === "ready") return;
    await updateAsset(assetId, { status: "downloading", error: "" }, options);
    const taskDirectory = join(assetStoragePaths(options).taskRoot, assetId);
    const extension = asset.kind === "image" ? ".jpg" : asset.transport === "hls" ? ".mp4" : new URL(asset.sourceUrl).pathname.toLowerCase().endsWith(".webm") ? ".webm" : ".mp4";
    const localFileName = `${assetId}${extension}`;
    const destination = join(taskDirectory, localFileName);
    try {
      const result = await downloadMediaDescriptor({ descriptor: asset, destination, taskDirectory });
      await publishAssetDownload(assetId, localFileName, result, options);
    } catch (error) {
      await rm(destination, { force: true });
      await updateAsset(assetId, { status: "failed", localFileName: "", error: error instanceof Error ? error.message : "媒体下载失败" }, options);
    } finally {
      await rm(taskDirectory, { recursive: true, force: true });
    }
  })().finally(() => activeJobs.delete(assetId));
  activeJobs.set(assetId, task);
  return task;
}

export async function retryAssetDownload(assetId: string, options: AssetStorageInput = {}) {
  await updateAsset(assetId, { status: "queued", error: "" }, options);
  return enqueueAssetDownload(assetId, options);
}
