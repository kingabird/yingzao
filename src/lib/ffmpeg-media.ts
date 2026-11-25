import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { assertPublicMediaUrl } from "./media-url-policy";

export class HlsMediaError extends Error {}

export type HlsVariant = { url: string; bandwidth: number; width: number; height: number; codecs: string; audioGroupId: string };
export type HlsAudioRendition = { url: string; groupId: string; isDefault: boolean; name: string };
type HlsResource = { url: string; type: "segment" | "key" | "map" };
export type HlsPlaylist =
  | { type: "master"; variants: HlsVariant[]; audioRenditions: HlsAudioRendition[] }
  | { type: "media"; resources: HlsResource[]; text: string; baseUrl: string; mapUrl: string; mediaKind: "video" | "audio" | "unknown"; width: number; height: number };

function attributes(line: string) {
  const result: Record<string, string> = {};
  for (const match of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/gi)) result[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, "");
  return result;
}

export function parseHlsPlaylist(text: string, sourceUrl: string): HlsPlaylist {
  if (!text.trimStart().startsWith("#EXTM3U")) throw new HlsMediaError("HLS 播放列表格式无效");
  const lines = text.split(/\r?\n/);
  const variants: HlsVariant[] = [];
  const audioRenditions: HlsAudioRendition[] = [];
  const resources: HlsResource[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const values = attributes(line);
      const next = lines.slice(index + 1).find((entry) => entry.trim() && !entry.trim().startsWith("#"))?.trim();
      if (next) {
        const [width = 0, height = 0] = String(values.RESOLUTION || "0x0").split("x").map(Number);
        variants.push({
          url: new URL(next, sourceUrl).toString(), bandwidth: Number(values.BANDWIDTH) || 0, width, height,
          codecs: values.CODECS || "", audioGroupId: values.AUDIO || "",
        });
      }
    }
    if (line.startsWith("#EXT-X-MEDIA:")) {
      const values = attributes(line);
      if (values.TYPE === "AUDIO" && values.URI) audioRenditions.push({
        url: new URL(values.URI, sourceUrl).toString(), groupId: values["GROUP-ID"] || "",
        isDefault: values.DEFAULT === "YES", name: values.NAME || "",
      });
    }
    if (line.startsWith("#EXT-X-KEY:")) {
      const values = attributes(line);
      if (values.METHOD && values.METHOD !== "NONE" && values.METHOD !== "AES-128") throw new HlsMediaError("暂不支持这种 HLS 加密方式");
      if (values.URI) resources.push({ url: new URL(values.URI, sourceUrl).toString(), type: "key" });
    } else if (line.startsWith("#EXT-X-MAP:")) {
      const values = attributes(line);
      if (values.URI) resources.push({ url: new URL(values.URI, sourceUrl).toString(), type: "map" });
    } else if (line && !line.startsWith("#") && !variants.some((variant) => variant.url === new URL(line, sourceUrl).toString())) {
      resources.push({ url: new URL(line, sourceUrl).toString(), type: "segment" });
    }
  }
  if (variants.length) return { type: "master", variants, audioRenditions };
  const mapUrl = resources.find((item) => item.type === "map")?.url || "";
  const pathHint = `${sourceUrl} ${mapUrl}`;
  const resolution = pathHint.match(/(?:^|\D)(\d{2,5})x(\d{2,5})(?:\D|$)/i);
  const mediaKind = /(?:\/aud\/|\/mp4a\/)/i.test(pathHint) && !/(?:\/vid\/|\/avc1\/|\/hvc1\/)/i.test(pathHint)
    ? "audio" : /(?:\/vid\/|\/avc1\/|\/hvc1\/)/i.test(pathHint) || resolution ? "video" : "unknown";
  return {
    type: "media", resources, text, baseUrl: sourceUrl, mapUrl, mediaKind,
    width: Number(resolution?.[1]) || 0, height: Number(resolution?.[2]) || 0,
  };
}

export function rewriteHlsMediaPlaylist(text: string, replacements: Map<string, string>, baseUrl?: string) {
  return text.split(/\r?\n/).map((line) => {
    if (line.startsWith("#EXT-X-KEY:") || line.startsWith("#EXT-X-MAP:")) {
      return line.replace(/URI="([^"]+)"/, (_, uri) => {
        const absolute = baseUrl ? new URL(uri, baseUrl).toString() : uri;
        const replacement = replacements.get(absolute) ?? replacements.get(uri);
        if (!replacement) throw new HlsMediaError(line.startsWith("#EXT-X-MAP:") ? "HLS 初始化片段未完成本地暂存" : "HLS 密钥未完成本地暂存");
        return `URI="${replacement}"`;
      });
    }
    if (!line.trim() || line.trim().startsWith("#")) return line;
    const absolute = baseUrl ? new URL(line.trim(), baseUrl).toString() : line.trim();
    const replacement = replacements.get(absolute) ?? replacements.get(line.trim());
    if (!replacement) throw new HlsMediaError("HLS 分片未完成本地暂存");
    return replacement;
  }).join("\n");
}

export function buildHlsRemuxArgs(localPlaylist: string, destination: string, audioPlaylist?: string) {
  const common = ["-nostdin", "-v", "error", "-y", "-protocol_whitelist", "file,crypto", "-allowed_extensions", "ALL", "-i", localPlaylist];
  if (audioPlaylist) common.push("-protocol_whitelist", "file,crypto", "-allowed_extensions", "ALL", "-i", audioPlaylist, "-map", "0:v:0", "-map", "1:a:0?");
  else common.push("-map", "0:v:0", "-map", "0:a:0?");
  return [...common, "-c", "copy", "-movflags", "+faststart", "-f", "mp4", destination];
}

export function buildDirectMuxArgs(videoPath: string, audioPath: string, destination: string) {
  return [
    "-nostdin", "-v", "error", "-y",
    "-i", videoPath, "-i", audioPath,
    "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest",
    "-movflags", "+faststart", "-f", "mp4", destination,
  ];
}

export function buildFfmpegRunnerInvocation(binary: string, args: string[], runnerPath = join(process.cwd(), "scripts", "ffmpeg-runner.mjs")) {
  return { executable: process.execPath, args: [runnerPath, binary, ...args] };
}

async function fetchPublicOnce(url: string, fetchImpl: typeof fetch, validateUrl: typeof assertPublicMediaUrl) {
  let current = url;
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    await validateUrl(current);
    const response = await fetchImpl(current, { redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 5) throw new HlsMediaError("HLS 重定向过多或无效");
      current = new URL(location, current).toString();
      continue;
    }
    if (!response.ok) throw new HlsMediaError(`HLS 下载失败（${response.status}）`);
    return { response, finalUrl: current };
  }
  throw new HlsMediaError("HLS 重定向过多");
}

async function fetchPublic<T>(url: string, fetchImpl: typeof fetch, validateUrl: typeof assertPublicMediaUrl, consume: (response: Response) => Promise<T>, retryDelayMs: number) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { response, finalUrl } = await fetchPublicOnce(url, fetchImpl, validateUrl);
      return { body: await consume(response), finalUrl };
    } catch (error) {
      if (error instanceof HlsMediaError) throw error;
      lastError = error;
      if (attempt < 2 && retryDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }
  const cause = lastError instanceof Error && "cause" in lastError && lastError.cause && typeof lastError.cause === "object"
    ? lastError.cause as { code?: unknown; message?: unknown }
    : undefined;
  const detail = typeof cause?.code === "string" ? cause.code : typeof cause?.message === "string" ? cause.message : lastError instanceof Error ? lastError.message : "网络错误";
  throw new HlsMediaError(`HLS 网络请求失败（${detail}）`);
}

export async function stageHlsMedia({ sourceUrl, taskDirectory, fetchImpl = fetch, validateUrl = assertPublicMediaUrl, retryDelayMs = 250 }: { sourceUrl: string; taskDirectory: string; fetchImpl?: typeof fetch; validateUrl?: typeof assertPublicMediaUrl; retryDelayMs?: number }) {
  await mkdir(taskDirectory, { recursive: true });
  let { body: playlistText, finalUrl } = await fetchPublic(sourceUrl, fetchImpl, validateUrl, (response) => response.text(), retryDelayMs);
  let parsed = parseHlsPlaylist(playlistText, finalUrl);
  if (parsed.type === "master") {
    const selected = [...parsed.variants].sort((left, right) => (right.width * right.height - left.width * left.height) || right.bandwidth - left.bandwidth)[0];
    if (!selected) throw new HlsMediaError("HLS 没有可用清晰度");
    ({ body: playlistText, finalUrl } = await fetchPublic(selected.url, fetchImpl, validateUrl, (response) => response.text(), retryDelayMs));
    parsed = parseHlsPlaylist(playlistText, finalUrl);
  }
  if (parsed.type !== "media") throw new HlsMediaError("HLS 媒体清单无效");
  const replacements = new Map<string, string>();
  let totalBytes = 0;
  for (const [index, resource] of parsed.resources.entries()) {
    const fetched = await fetchPublic(resource.url, fetchImpl, validateUrl, async (response) => new Uint8Array(await response.arrayBuffer()), retryDelayMs);
    const bytes = fetched.body;
    totalBytes += bytes.byteLength;
    if (totalBytes > 2 * 1024 * 1024 * 1024) throw new HlsMediaError("视频超过 2 GiB 大小限制");
    const suffix = extname(new URL(fetched.finalUrl).pathname) || (resource.type === "key" ? ".key" : resource.type === "map" ? ".mp4" : ".ts");
    const filename = `resource-${index}${suffix}`;
    await writeFile(join(taskDirectory, filename), bytes);
    replacements.set(resource.url, filename);
  }
  const localPlaylist = join(taskDirectory, "local.m3u8");
  await writeFile(localPlaylist, rewriteHlsMediaPlaylist(parsed.text, replacements, parsed.baseUrl), "utf8");
  return { localPlaylist, byteSize: totalBytes };
}

export async function remuxHls({ localPlaylist, audioPlaylist, destination, signal, binary = process.env.YINGZAO_FFMPEG_BIN || "ffmpeg" }: { localPlaylist: string; audioPlaylist?: string; destination: string; signal?: AbortSignal; binary?: string }) {
  await new Promise<void>((resolve, reject) => {
    const invocation = buildFfmpegRunnerInvocation(binary, buildHlsRemuxArgs(localPlaylist, destination, audioPlaylist));
    const child = spawn(invocation.executable, invocation.args, { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timeout = setTimeout(() => child.kill("SIGTERM"), 30 * 60 * 1000);
    timeout.unref();
    const abort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", abort, { once: true });
    child.stderr.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-8000); });
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) reject(new HlsMediaError("视频下载已取消"));
      else if (code === 0) resolve();
      else reject(new HlsMediaError(stderr.trim().split("\n").at(-1) || `FFmpeg 退出码 ${code}`));
    });
  });
}

export async function muxDirectMedia({ videoPath, audioPath, destination, signal, binary = process.env.YINGZAO_FFMPEG_BIN || "ffmpeg" }: { videoPath: string; audioPath: string; destination: string; signal?: AbortSignal; binary?: string }) {
  await new Promise<void>((resolve, reject) => {
    const invocation = buildFfmpegRunnerInvocation(binary, buildDirectMuxArgs(videoPath, audioPath, destination));
    const child = spawn(invocation.executable, invocation.args, { shell: false, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    const timeout = setTimeout(() => child.kill("SIGTERM"), 30 * 60 * 1000);
    timeout.unref();
    const abort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", abort, { once: true });
    child.stderr.on("data", (chunk: Buffer) => { stderr = `${stderr}${chunk.toString("utf8")}`.slice(-8000); });
    child.once("error", reject);
    child.once("close", (code) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      if (signal?.aborted) reject(new HlsMediaError("视频下载已取消"));
      else if (code === 0) resolve();
      else reject(new HlsMediaError(stderr.trim().split("\n").at(-1) || `FFmpeg 退出码 ${code}`));
    });
  });
}
