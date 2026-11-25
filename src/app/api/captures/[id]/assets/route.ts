import { assertPublicMediaUrl, MediaUrlPolicyError } from "@/lib/media-url-policy";
import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assetCorsHeaders, isAllowedCaptureOrigin } from "@/lib/capture-api";
import { AssetValidationError, createAssetJob, listAssetsForCapture } from "@/lib/assets";
import { getCapture } from "@/lib/captures";
import { enqueueAssetDownload } from "@/lib/media-downloader";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };

function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: assetCorsHeaders(request.headers.get("origin")) });
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: assetCorsHeaders(origin) });
}

export async function GET(request: Request, context: Context) {
  if (!isAllowedCaptureOrigin(request.url, request.headers.get("origin"))) return json(request, { error: "不允许从这个网页读取素材" }, 403);
  const id = (await context.params).id;
  if (!await getCapture(id)) return json(request, { error: "没有找到这条采集内容" }, 404);
  return json(request, { assets: await listAssetsForCapture(id) });
}

export async function POST(request: Request, context: Context) {
  try {
    assertTrustedMutationRequest(request, { source: "same-origin-or-extension", contentType: "json" });
    const id = (await context.params).id;
    const capture = await getCapture(id);
    const headers = assetCorsHeaders(request.headers.get("origin"));
    if (!capture) return apiError(404, "capture_not_found", "没有找到这条采集内容", headers);
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new AssetValidationError("媒体数据格式无效");
    const record = body as Record<string, unknown>;
    await assertPublicMediaUrl(String(record.sourceUrl || ""));
    if (record.audioSourceUrl) await assertPublicMediaUrl(String(record.audioSourceUrl));
    const result = await createAssetJob(id, body, capture.promptId);
    if (!result.reused || result.asset.status === "failed") void enqueueAssetDownload(result.asset.id);
    return json(request, { assetId: result.asset.id, reused: result.reused }, result.reused ? 200 : 202);
  } catch (error) {
    const headers = assetCorsHeaders(request.headers.get("origin"));
    const policyError = localRequestErrorResponse(error, headers);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON", headers);
    if (error instanceof AssetValidationError || error instanceof MediaUrlPolicyError) return apiError(400, "asset_validation", error.message, headers);
    return apiError(500, "asset_download_create_failed", "无法创建素材下载任务", headers);
  }
}
