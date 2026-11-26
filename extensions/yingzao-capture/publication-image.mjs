import { LOCAL_SERVICE_BASES } from "./service-target.mjs";

const localBases = new Set(LOCAL_SERVICE_BASES);

// Called only after the worker checks the sender's platform and active tab.
export async function readPublicationImage(session, imageId, fetcher = fetch) {
  if (!session || !localBases.has(session.localBase) || !/^[a-zA-Z0-9_-]+$/.test(session.publicationId || "") || !session.handoffToken || typeof imageId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(imageId)) throw new Error("发布图片请求无效");
  const endpoint = session.publicationSource === "pose" ? "pose-publications" : "article-publications";
  const response = await fetcher(`${session.localBase}/api/${endpoint}/${session.publicationId}/images/${imageId}`, {
    credentials: "include", headers: { authorization: `Bearer ${session.handoffToken}` },
  });
  if (!response.ok) throw new Error(response.status === 401 ? "请先在 Chrome 中登录映造" : "无法读取发布图片");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  return btoa(binary);
}
