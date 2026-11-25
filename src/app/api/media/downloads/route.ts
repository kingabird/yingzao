import { apiError, localRequestErrorResponse } from "@/lib/api-response";
import { assetCorsHeaders, isAllowedCaptureOrigin } from "@/lib/capture-api";
import { AssetValidationError } from "@/lib/assets";
import { createBrowserDownloadJob } from "@/lib/browser-downloads";
import { MediaUrlPolicyError } from "@/lib/media-url-policy";
import { assertTrustedMutationRequest } from "@/lib/local-request-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function json(request: Request, body: unknown, status = 200) {
  return Response.json(body, { status, headers: assetCorsHeaders(request.headers.get("origin")) });
}

export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");
  if (!isAllowedCaptureOrigin(request.url, origin)) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: assetCorsHeaders(origin) });
}

export async function POST(request: Request) {
  try {
    assertTrustedMutationRequest(request, { source: "same-origin-or-extension", contentType: "json" });
    const { job, task } = await createBrowserDownloadJob(await request.json());
    void task.catch(() => undefined);
    return json(request, { jobId: job.id }, 202);
  } catch (error) {
    const headers = assetCorsHeaders(request.headers.get("origin"));
    const policyError = localRequestErrorResponse(error, headers);
    if (policyError) return policyError;
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "请求数据不是有效 JSON", headers);
    if (error instanceof AssetValidationError || error instanceof MediaUrlPolicyError) return apiError(400, "asset_validation", error.message, headers);
    return apiError(500, "media_download_create_failed", "无法创建视频下载任务", headers);
  }
}
