const LOCAL_BASES = new Set(["http://127.0.0.1:3000", "http://localhost:3000", "https://studio.example.org"]);

export function buildXiaohongshuPublishUrl(mode) {
  const target = mode === "long-form" ? "article" : "image";
  return `https://creator.xiaohongshu.com/publish/publish?source=official&from=tab_switch&target=${target}`;
}

export function normalizeXiaohongshuPublishCommand(value) {
  if (!value || typeof value !== "object") return undefined;
  const publicationId = typeof value.publicationId === "string" ? value.publicationId.trim() : "";
  const handoffToken = typeof value.handoffToken === "string" ? value.handoffToken.trim() : "";
  const localBase = typeof value.localBase === "string" ? value.localBase.trim().replace(/\/$/, "") : "";
  const publicationSource = value.publicationSource === "pose" ? "pose" : "article";
  if (!publicationId || publicationId === "." || publicationId === ".." || publicationId.includes("/") || !handoffToken || !LOCAL_BASES.has(localBase)) return undefined;
  return publicationSource === "pose" ? { publicationId, handoffToken, localBase, publicationSource } : { publicationId, handoffToken, localBase };
}
