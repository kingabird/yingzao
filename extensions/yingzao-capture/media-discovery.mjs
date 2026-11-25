function httpUrl(value, baseUrl) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim(), baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

function number(value) {
  return Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;
}

export function rankImageCandidates(candidates, limit = 100) {
  const unique = new Map();
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const url = httpUrl(candidate?.url);
    const width = number(candidate?.width);
    const height = number(candidate?.height);
    if (!url || Math.max(width, height) < 600) continue;
    const normalized = { url, width, height, alt: typeof candidate?.alt === "string" ? candidate.alt.trim() : "" };
    const existing = unique.get(url);
    if (!existing || width * height > existing.width * existing.height) unique.set(url, normalized);
  }
  return [...unique.values()].sort((left, right) => right.width * right.height - left.width * left.height).slice(0, Math.max(0, limit));
}

function inferredVideoKey(candidate, url) {
  if (typeof candidate?.groupKey === "string" && candidate.groupKey.trim()) return candidate.groupKey.trim();
  const pathname = new URL(url).pathname;
  return pathname.split("/").pop()?.replace(/\.(m3u8|mp4|webm)$/i, "").replace(/[-_.](\d{3,4})p?$/i, "") || url;
}

function youtubeVideoId(value) {
  try {
    const url = new URL(value);
    if (url.hostname === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] || "";
    if (url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com")) {
      if (url.pathname === "/watch") return url.searchParams.get("v") || "";
      const match = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/?]+)/);
      return match?.[1] || "";
    }
  } catch {}
  return "";
}

function youtubeDimensions(itag) {
  const heights = {
    160: 144, 133: 240, 134: 360, 135: 480, 136: 720, 137: 1080,
    278: 144, 242: 240, 243: 360, 244: 480, 247: 720, 248: 1080,
    394: 144, 395: 240, 396: 360, 397: 480, 398: 720, 399: 1080,
    298: 720, 299: 1080, 302: 720, 303: 1080,
  };
  const height = heights[Number(itag)] || 0;
  if (!height) return [0, 0];
  return [Math.round(height * 16 / 9), height];
}

function youtubePlaybackCandidate(url, details) {
  const parsed = new URL(url);
  if (!(parsed.hostname === "googlevideo.com" || parsed.hostname.endsWith(".googlevideo.com")) || parsed.pathname !== "/videoplayback") return undefined;
  const mime = parsed.searchParams.get("mime") || "";
  const mediaRole = mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "";
  if (!mediaRole || (details?.type !== "media" && details?.type !== "xmlhttprequest")) return undefined;
  const size = (parsed.searchParams.get("size") || "").match(/^(\d{2,5})x(\d{2,5})$/);
  const inferredSize = youtubeDimensions(parsed.searchParams.get("itag"));
  const tabId = Number.isInteger(details?.tabId) ? details.tabId : -1;
  const videoId = youtubeVideoId(details?.documentUrl || details?.initiator || "");
  return {
    url,
    kind: "direct",
    mediaRole,
    groupKey: `youtube:${videoId || `tab-${tabId}`}`,
    width: Number(size?.[1]) || inferredSize[0],
    height: Number(size?.[2]) || inferredSize[1],
    bitrate: number(parsed.searchParams.get("bitrate")),
    durationSec: number(parsed.searchParams.get("dur")),
    container: mime.split("/")[1]?.split(";")[0] || "",
    tabId,
    observedAt: Date.now(),
  };
}

export function groupVideoCandidates(candidates, limit = 3) {
  const inputs = Array.isArray(candidates) ? candidates : [];
  const audioByGroup = new Map();
  for (const candidate of inputs) {
    const url = httpUrl(candidate?.url);
    if (!url || candidate?.mediaRole !== "audio" || typeof candidate?.groupKey !== "string") continue;
    const tracks = audioByGroup.get(candidate.groupKey) || [];
    tracks.push({ url, bitrate: number(candidate.bitrate), container: candidate.container || "" });
    tracks.sort((left, right) => right.bitrate - left.bitrate);
    audioByGroup.set(candidate.groupKey, tracks);
  }
  const groups = new Map();
  for (const candidate of inputs) {
    const url = httpUrl(candidate?.url);
    if (!url || candidate?.mediaRole === "audio" || (candidate?.kind !== "direct" && candidate?.kind !== "hls")) continue;
    const key = inferredVideoKey(candidate, url);
    if (!groups.has(key)) groups.set(key, { key, variants: [] });
    const group = groups.get(key);
    if (group.variants.some((variant) => variant.url === url)) continue;
    const audioTracks = audioByGroup.get(key) || [];
    const audio = candidate.hasAudio ? undefined : audioTracks.find((track) => !candidate.container || track.container === candidate.container) || audioTracks[0];
    group.variants.push({
      url,
      kind: candidate.kind,
      width: number(candidate.width),
      height: number(candidate.height),
      bitrate: number(candidate.bitrate),
      durationSec: number(candidate.durationSec),
      posterUrl: httpUrl(candidate.posterUrl),
      audioSourceUrl: httpUrl(candidate.audioSourceUrl) || audio?.url || "",
      container: typeof candidate.container === "string" ? candidate.container : "",
    });
    group.variants.sort((left, right) => (right.width * right.height - left.width * left.height) || (right.bitrate - left.bitrate));
  }
  return [...groups.values()].slice(0, Math.max(0, limit));
}

export function classifyObservedMedia(details) {
  const url = httpUrl(details?.url);
  if (!url) return undefined;
  const youtube = youtubePlaybackCandidate(url, details);
  if (youtube) return youtube;
  const pathname = new URL(url).pathname.toLowerCase();
  const contentType = String(details?.contentType || "").toLowerCase();
  const kind = pathname.endsWith(".m3u8") || contentType.includes("mpegurl")
    ? "hls"
    : details?.type === "media" && (pathname.endsWith(".mp4") || pathname.endsWith(".webm") || contentType.startsWith("video/"))
      ? "direct"
      : undefined;
  if (!kind) return undefined;
  return { url, kind, tabId: Number.isInteger(details?.tabId) ? details.tabId : -1, observedAt: Date.now() };
}

export function scanPageMedia() {
  const pageUrl = window.location.href;
  const images = [];
  const videos = [];
  const normalizeUrl = (value) => {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value.trim(), pageUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      url.hash = "";
      return url.toString();
    } catch { return ""; }
  };
  const assignedObject = (text, marker) => {
    const markerIndex = text.indexOf(marker);
    if (markerIndex < 0) return undefined;
    const start = text.indexOf("{", markerIndex + marker.length);
    if (start < 0) return undefined;
    let depth = 0;
    let quoted = false;
    let escaped = false;
    for (let index = start; index < text.length; index += 1) {
      const character = text[index];
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') quoted = false;
        continue;
      }
      if (character === '"') quoted = true;
      else if (character === "{") depth += 1;
      else if (character === "}" && --depth === 0) {
        try { return JSON.parse(text.slice(start, index + 1)); } catch { return undefined; }
      }
    }
    return undefined;
  };
  const addImage = (url, width = 0, height = 0, alt = "") => images.push({ url: normalizeUrl(url), width: Number(width) || 0, height: Number(height) || 0, alt });
  const rankImages = (values) => {
    const unique = new Map();
    for (const item of values) {
      if (!item.url || Math.max(item.width, item.height) < 600) continue;
      const previous = unique.get(item.url);
      if (!previous || item.width * item.height > previous.width * previous.height) unique.set(item.url, item);
    }
    return [...unique.values()].sort((left, right) => right.width * right.height - left.width * left.height).slice(0, 100);
  };

  for (const image of document.images) {
    if (!image.getClientRects().length) continue;
    addImage(image.currentSrc || image.src, image.naturalWidth, image.naturalHeight, image.alt);
    for (const entry of String(image.srcset || "").split(",")) addImage(entry.trim().split(/\s+/)[0], image.naturalWidth, image.naturalHeight, image.alt);
  }
  for (const video of document.querySelectorAll("video")) {
    if (!video.getClientRects().length) continue;
    addImage(video.poster, video.videoWidth, video.videoHeight, "视频封面");
    for (const source of [video.currentSrc, video.src, ...[...video.querySelectorAll("source")].map((item) => item.src)]) {
      const url = normalizeUrl(source);
      if (url) videos.push({ url, kind: /\.m3u8(?:$|\?)/i.test(url) ? "hls" : "direct", width: video.videoWidth, height: video.videoHeight, posterUrl: normalizeUrl(video.poster) });
    }
  }
  for (const script of document.querySelectorAll("script")) {
    const response = assignedObject(script.textContent || "", "ytInitialPlayerResponse =");
    if (!response?.streamingData) continue;
    const videoId = typeof response.videoDetails?.videoId === "string" ? response.videoDetails.videoId : "";
    const thumbnails = Array.isArray(response.videoDetails?.thumbnail?.thumbnails) ? response.videoDetails.thumbnail.thumbnails : [];
    const posterUrl = normalizeUrl(thumbnails.at(-1)?.url || "");
    for (const format of [...(response.streamingData.formats || []), ...(response.streamingData.adaptiveFormats || [])]) {
      const url = normalizeUrl(format?.url);
      const mimeType = typeof format?.mimeType === "string" ? format.mimeType : "";
      const mediaRole = mimeType.startsWith("video/") ? "video" : mimeType.startsWith("audio/") ? "audio" : "";
      if (!url || !mediaRole) continue;
      videos.push({
        url,
        kind: "direct",
        mediaRole,
        groupKey: `youtube:${videoId || "current"}`,
        width: Number(format.width) || 0,
        height: Number(format.height) || 0,
        bitrate: Number(format.bitrate) || 0,
        durationSec: Number(format.approxDurationMs) / 1000 || 0,
        posterUrl,
        container: mimeType.split("/")[1]?.split(";")[0] || "",
        hasAudio: Boolean(format.audioQuality || format.audioSampleRate),
      });
    }
    break;
  }
  const visitStructuredData = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) visitStructuredData(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const types = Array.isArray(value["@type"]) ? value["@type"] : [value["@type"]];
    if (types.includes("VideoObject")) {
      const url = normalizeUrl(value.contentUrl);
      const thumbnails = Array.isArray(value.thumbnailUrl) ? value.thumbnailUrl : [value.thumbnailUrl];
      if (url) videos.push({
        url,
        kind: /\.m3u8(?:$|\?)/i.test(url) ? "hls" : "direct",
        width: Number(value.width) || 0,
        height: Number(value.height) || 0,
        posterUrl: normalizeUrl(thumbnails.find((thumbnail) => typeof thumbnail === "string") || ""),
      });
    }
    for (const nested of Object.values(value)) visitStructuredData(nested);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { visitStructuredData(JSON.parse(script.textContent || "")); } catch {}
  }
  for (const element of document.querySelectorAll("body *")) {
    if (!element.getClientRects().length) continue;
    const background = getComputedStyle(element).backgroundImage;
    for (const match of background.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
      const rect = element.getBoundingClientRect();
      addImage(match[1], Math.round(rect.width), Math.round(rect.height));
    }
  }
  return { images: rankImages(images), videos };
}
