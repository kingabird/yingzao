export function qualityLabel(variant) {
  const size = variant?.width && variant?.height ? `${variant.width} × ${variant.height}` : "自动画质";
  const bitrate = Number(variant?.bitrate) > 0 ? ` · ${(Number(variant.bitrate) / 1_000_000).toFixed(1)} Mbps` : "";
  return `${size}${bitrate}`;
}

export function emptyVideoMessage(sourceUrl) {
  try {
    const host = new URL(sourceUrl).hostname;
    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com")) return "请先播放视频几秒，再重新打开“下载视频”";
  } catch {}
  return "暂未发现视频";
}

function isHlsInitializationUrl(value) {
  try {
    return /\/amplify_video\/\d+\/(?:aud\/mp4a|vid\/(?:avc1|hvc1))\/0\/0\//i.test(new URL(value).pathname);
  } catch {
    return false;
  }
}

function stableUrlIdentity(value) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

function videoGroupIdentity(group) {
  for (const variant of group.variants || []) {
    const match = variant.url?.match(/\/(amplify_video|ext_tw_video)\/(\d+)\//i);
    if (match) return `x:${match[1].toLowerCase()}:${match[2]}`;
  }
  const poster = group.posterUrl || group.variants?.find((variant) => variant.posterUrl)?.posterUrl;
  return poster ? `poster:${stableUrlIdentity(poster)}` : `key:${group.key}`;
}

function mergeVideoVariants(groups) {
  const byQuality = new Map();
  for (const variant of groups.flatMap((group) => group.variants || [])) {
    const quality = variant.width && variant.height ? `${variant.width}x${variant.height}` : `url:${stableUrlIdentity(variant.url)}`;
    const existing = byQuality.get(quality);
    if (!existing || (existing.kind === "hls" && variant.kind === "direct")) byQuality.set(quality, variant);
  }
  return [...byQuality.values()].sort((left, right) =>
    (right.width * right.height - left.width * left.height)
    || (right.bitrate - left.bitrate)
    || (left.kind === "direct" ? -1 : 1));
}

export function mergeInspectedVideoGroups(existing, inspected) {
  const current = (Array.isArray(existing) ? existing : [])
    .map((group) => ({ ...group, variants: (Array.isArray(group?.variants) ? group.variants : []).filter((variant) => !isHlsInitializationUrl(variant?.url)) }))
    .filter((group) => group.variants.length);
  const normalized = (Array.isArray(inspected) ? inspected : []).map((group) => ({
    ...group,
    variants: (Array.isArray(group?.variants) ? group.variants : [])
      .filter((variant) => variant?.url && (variant.width || variant.height || !/\/(?:aud|mp4a)\//i.test(variant.url)))
      .map((variant) => ({ ...variant, kind: "hls", posterUrl: variant.posterUrl || group.posterUrl || "" })),
  })).filter((group) => group.variants.length);
  if (!normalized.length) return current;
  const direct = current.map((group) => ({ ...group, variants: group.variants.filter((variant) => variant.kind === "direct") })).filter((group) => group.variants.length);
  const grouped = new Map();
  for (const group of [...direct, ...normalized]) {
    const identity = videoGroupIdentity(group);
    const matches = grouped.get(identity) || [];
    matches.push(group);
    grouped.set(identity, matches);
  }
  return [...grouped.values()].map((groups) => ({
    ...groups[0],
    posterUrl: groups.find((group) => group.posterUrl)?.posterUrl || groups[0].variants.find((variant) => variant.posterUrl)?.posterUrl || "",
    variants: mergeVideoVariants(groups),
  }));
}

export function previewSource(variant, asset) {
  if (asset?.status === "ready" && asset.assetId) return { mode: "local", url: `/api/assets/${asset.assetId}/file` };
  if (variant?.kind === "hls") return { mode: "hls", url: variant.previewUrl || variant.url };
  return { mode: "direct", url: variant?.url || "" };
}

export function nextActivePreview(currentKey, requestedKey) {
  return currentKey === requestedKey ? "" : requestedKey;
}
