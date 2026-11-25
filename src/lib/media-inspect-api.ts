import { localRequestErrorResponse } from "./api-response";
import { assetCorsHeaders, isAllowedCaptureOrigin } from "./capture-api";
import { HlsInspectionError, inspectHlsSources } from "./hls-inspector";
import { assertTrustedMutationRequest } from "./local-request-policy";

type Inspector = typeof inspectHlsSources;
class MediaInspectRequestError extends Error {}

function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: assetCorsHeaders(request.headers.get("origin")) });
}

export function handleMediaInspectOptions(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: assetCorsHeaders(origin) });
}

export async function handleMediaInspectPost(request: Request, inspect: Inspector = inspectHlsSources) {
  try {
    assertTrustedMutationRequest(request, { source: "same-origin-or-extension", contentType: "json" });
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new MediaInspectRequestError("媒体检查数据格式无效");
    const record = body as Record<string, unknown>;
    if (!Array.isArray(record.sourceUrls) || record.sourceUrls.length > 20 || record.sourceUrls.some((url) => typeof url !== "string" || !/^https?:\/\//i.test(url))) {
      throw new MediaInspectRequestError("sourceUrls 必须包含不超过 20 个 HTTP(S) 地址");
    }
    if (record.posterUrl !== undefined && typeof record.posterUrl !== "string") throw new MediaInspectRequestError("posterUrl 格式无效");
    const videoGroups = await inspect(record.sourceUrls as string[], { posterUrl: String(record.posterUrl || "") });
    return json(request, { videoGroups });
  } catch (error) {
    const policyError = localRequestErrorResponse(error, assetCorsHeaders(request.headers.get("origin")));
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return json(request, { error: "请求数据不是有效 JSON" }, 400);
    if (error instanceof MediaInspectRequestError) return json(request, { error: error.message }, 400);
    if (error instanceof HlsInspectionError) return json(request, { error: error.message }, 502);
    return json(request, { error: error instanceof Error ? error.message : "无法检查远程媒体" }, 502);
  }
}
