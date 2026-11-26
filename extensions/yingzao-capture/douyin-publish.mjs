import { LOCAL_SERVICE_BASES } from "./service-target.mjs";

const LOCAL_BASES = new Set(LOCAL_SERVICE_BASES);
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export function buildDouyinPublishUrl() {
  return "https://creator.douyin.com/creator-micro/content/upload";
}

export function normalizeDouyinPublishCommand(value) {
  if (!value || typeof value !== "object") return undefined;
  const publicationId = typeof value.publicationId === "string" ? value.publicationId.trim() : "";
  const handoffToken = typeof value.handoffToken === "string" ? value.handoffToken.trim() : "";
  const localBase = typeof value.localBase === "string" ? value.localBase.trim() : "";
  const publicationSource = value.publicationSource === "pose" ? "pose" : "article";
  if (!SAFE_ID.test(publicationId) || !handoffToken || !LOCAL_BASES.has(localBase)) return undefined;
  return publicationSource === "pose" ? { publicationId, handoffToken, localBase, publicationSource } : { publicationId, handoffToken, localBase };
}
