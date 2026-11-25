import { assertPublicMediaUrl } from "./media-url-policy";
import { HlsMediaError, parseHlsPlaylist } from "./ffmpeg-media";

const MAX_SOURCES = 20;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;

export class HlsInspectionError extends Error {}

export type HlsPreviewVariant = {
  url: string;
  width: number;
  height: number;
  bitrate: number;
  codecs: string;
  audioSourceUrl: string;
  previewUrl: string;
};

export type HlsPreviewGroup = { key: string; variants: HlsPreviewVariant[]; posterUrl: string };

type Options = {
  fetchImpl?: typeof fetch;
  validateUrl?: (url: string) => Promise<unknown>;
  posterUrl?: string;
  timeoutMs?: number;
};

function groupKey(url: string) {
  const match = new URL(url).pathname.match(/\/amplify_video\/(\d+)\//);
  return match ? `x-amplify-${match[1]}` : url;
}

async function readBounded(response: Response) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_MANIFEST_BYTES) {
      await reader.cancel();
      throw new HlsInspectionError("HLS 清单超过 2 MiB 限制");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function fetchManifest(url: string, options: Required<Pick<Options, "fetchImpl" | "validateUrl" | "timeoutMs">>) {
  let current = url;
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    await options.validateUrl(current);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
    timeout.unref?.();
    try {
      const response = await options.fetchImpl(current, { redirect: "manual", signal: controller.signal });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || redirects === 5) throw new HlsInspectionError("HLS 重定向过多或无效");
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) throw new HlsInspectionError(`HLS 清单读取失败（${response.status}）`);
      return { text: await readBounded(response), finalUrl: current };
    } catch (error) {
      if (error instanceof HlsInspectionError) throw error;
      if (controller.signal.aborted) throw new HlsInspectionError("HLS 清单读取超时");
      throw new HlsInspectionError(error instanceof Error ? error.message : "HLS 清单读取失败");
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new HlsInspectionError("HLS 重定向过多");
}

export async function inspectHlsSources(sourceUrls: string[], options: Options = {}): Promise<HlsPreviewGroup[]> {
  if (!Array.isArray(sourceUrls) || sourceUrls.length > MAX_SOURCES) throw new HlsInspectionError("一次最多检查 20 个 HLS 地址");
  const urls = [...new Set(sourceUrls.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))];
  const resolved = {
    fetchImpl: options.fetchImpl || fetch,
    validateUrl: options.validateUrl || assertPublicMediaUrl,
    timeoutMs: options.timeoutMs || 15_000,
  };
  const groups = new Map<string, { variants: HlsPreviewVariant[]; audioUrls: string[] }>();

  for (const requestedUrl of urls) {
    try {
      const manifest = await fetchManifest(requestedUrl, resolved);
      const playlist = parseHlsPlaylist(manifest.text, manifest.finalUrl);
      const key = groupKey(manifest.finalUrl);
      const group = groups.get(key) || { variants: [], audioUrls: [] };
      if (playlist.type === "master") {
        for (const variant of playlist.variants) {
          const audio = playlist.audioRenditions
            .filter((item) => !variant.audioGroupId || item.groupId === variant.audioGroupId)
            .sort((left, right) => Number(right.isDefault) - Number(left.isDefault))[0];
          group.variants.push({
            url: variant.url, previewUrl: variant.url, width: variant.width, height: variant.height,
            bitrate: variant.bandwidth, codecs: variant.codecs, audioSourceUrl: audio?.url || "",
          });
        }
      } else if (playlist.mediaKind === "audio") {
        group.audioUrls.push(manifest.finalUrl);
      } else {
        group.variants.push({
          url: manifest.finalUrl, previewUrl: manifest.finalUrl, width: playlist.width, height: playlist.height,
          bitrate: 0, codecs: "", audioSourceUrl: "",
        });
      }
      groups.set(key, group);
    } catch (error) {
      if (error instanceof HlsInspectionError) throw error;
      if (error instanceof HlsMediaError) throw new HlsInspectionError(error.message);
      throw error;
    }
  }

  return [...groups.entries()].flatMap(([key, group]) => {
    if (!group.variants.length) return [];
    const audioSourceUrl = group.audioUrls[0] || "";
    const seen = new Set<string>();
    const variants = group.variants
      .map((variant) => ({ ...variant, audioSourceUrl: variant.audioSourceUrl || audioSourceUrl }))
      .filter((variant) => !seen.has(variant.url) && seen.add(variant.url))
      .sort((left, right) => (right.width * right.height - left.width * left.height) || right.bitrate - left.bitrate);
    return [{ key, variants, posterUrl: options.posterUrl || "" }];
  });
}
